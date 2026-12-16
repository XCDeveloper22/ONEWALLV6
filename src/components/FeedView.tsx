import type { User } from '@supabase/supabase-js';
import {
  AlertCircle,
  BadgeCheck,
  Ban,
  BarChart3,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Crown,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileEdit,
  FileSpreadsheet,
  FileText,
  Film,
  Flag,
  Flame,
  Globe,
  Heart,
  History,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Paperclip,
  Pause,
  Pencil,
  Phone,
  Pin,
  Play,
  Plus,
  Presentation,
  RefreshCw,
  Repeat2,
  Search,
  Send,
  Store,
  Trash2,
  UploadCloud,
  UserCheck,
  UserPlus,
  Video as VideoIcon,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { DISCORD_SERVER_URL } from '../lib/identity';
import { copyPictureToClipboard } from '../lib/imageClipboard';
import {
  AnonymousPixelAvatar,
  getStoredAnonNickname,
  hasConfiguredAnonNickname,
  useAnonymousNickname,
} from '../lib/pixelAvatar';
import {
  encodeFeedRepostCaption,
  parseFeedRepostCaption,
  summarizeSharedPostPreview,
} from '../lib/sharedPost';
import {
  createFeedPost,
  deleteFeedPost,
  DOCUMENT_ACCEPT_ATTR,
  FEED_SETUP_SQL,
  type FeedSetupReason,
  getDocumentMeta,
  uploadFeedMediaFiles,
  validateFeedFile,
} from '../services/feedService';
import { extractUniqueUrls } from '../services/linkPreviewService';
import {
  checkDuplicateSpam,
  checkRateLimit,
  type ContentPolicyConfig,
  containsExternalUrl,
  DEFAULT_CONTENT_POLICIES,
  type FeatureFlags,
  findBlockedWordMatch,
  useUserSafety,
} from '../services/moderationService';
import {
  createFeedComment,
  deleteFeedComment,
  notifyAllUsersOfOwnerPost,
  toggleFeedReaction,
} from '../services/socialService';
import {
  createUserStory,
  deleteUserStory,
  fetchMyStoryViewsSummary,
  fetchStoryViewers,
  recordStoryView,
  subscribeToStoryViews,
} from '../services/storiesService';
import type { VerificationMap } from '../services/verificationService';
import type { ConfessionRecord, SaveItemInput } from '../types/features';
import type { MarketplaceItemRecord } from '../types/marketplace';
import {
  type FeedFilterMode,
  type FeedMediaType,
  type FeedPostRecord,
  isStoryPost,
  MAX_FEED_MEDIA_COUNT,
} from '../types/feed';
import type { OnlineUserPresence } from '../types/presence';
import {
  type FeedCommentRecord,
  type FeedReactionRecord,
  type FeedReactionType,
  REACTION_OPTIONS,
  type UserFollowRecord,
} from '../types/social';
import {
  isVideoStory,
  STORY_CAPTION_MAX,
  type StoryAuthorGroup,
  type StoryBackdropTone,
  type StoryViewRecord,
  type UserStoryRecord,
} from '../types/stories';
import { AdSenseUnit } from './AdSenseUnit';
import { AnonymousNicknameModal } from './AnonymousNicknameModal';
import { DiscordIcon } from './DiscordIcon';
import { ExpandableText } from './ExpandableText';
import { LinkPreviewCard } from './LinkPreviewCard';
import type { ResolvedMemberProfile } from './ProfileView';
import { ReportModal, type ReportTargetRequest } from './ReportModal';
import {
  findMentionQuery,
  insertMentionToken,
  MentionSuggestionsPopover,
} from './RichTextWithMentions';
import { UserBadges } from './RoleBadge';
import { StoryArchiveModal } from './StoryArchiveModal';
import { useToast } from './ToastProvider';
import { UserAvatar } from './UserAvatar';

interface FeedDraftItem {
  id: string;
  caption: string;
  isAnon: boolean;
  updatedAt: string;
}

const DISMISSED_PREVIEW_STORAGE_KEY = 'onewall_dismissed_post_previews_v1';

function readDismissedPreviewsMap(): Record<string, string[]> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(DISMISSED_PREVIEW_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string[]>) : {};
  } catch {
    return {};
  }
}

function saveDismissedPreviewsForPost(postId: string, urls: string[]): void {
  if (typeof window === 'undefined' || !postId || urls.length === 0) return;
  try {
    const map = readDismissedPreviewsMap();
    map[postId] = urls;
    window.localStorage.setItem(DISMISSED_PREVIEW_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage issues
  }
}

interface FeedViewProps {
  user: User;
  displayName: string;
  avatarUrl: string | null;
  isOwner: boolean;
  isDeveloper?: boolean;
  isVerified: boolean;
  verificationMap: VerificationMap;
  membersMap?: Record<string, ResolvedMemberProfile>;
  developerUserIds?: string[];
  readOnlyMode?: { enabled: boolean; message: string };
  blockedWords?: string[];
  featureFlags?: FeatureFlags;
  contentPolicies?: ContentPolicyConfig;
  requireVerifiedToPost?: boolean;
  pinnedFeedPostId?: string | null;
  onTogglePinPost?: (postId: string | null) => void;
  follows: UserFollowRecord[];
  onlineUsers?: OnlineUserPresence[];
  reactions: FeedReactionRecord[];
  comments: FeedCommentRecord[];
  posts: FeedPostRecord[];
  stories?: UserStoryRecord[];
  confessions?: ConfessionRecord[];
  marketplaceItems?: MarketplaceItemRecord[];
  isLoading: boolean;
  isRefreshing: boolean;
  setupReason: FeedSetupReason | null;
  errorBanner: string | null;
  filterMode: FeedFilterMode;
  searchQuery: string;
  selectedPostId: string | null;
  onFilterChange: (mode: FeedFilterMode) => void;
  onSearchChange: (value: string) => void;
  onRefresh: () => void;
  onRetrySetup: () => void;
  onPostCreated: (post: FeedPostRecord) => void;
  onPostDeleted: (postId: string) => void;
  onStoryCreated?: (story: UserStoryRecord) => void;
  onStoryDeleted?: (storyId: string) => void;
  onSendPostToDm?: (partnerId: string, post: FeedPostRecord) => Promise<void>;
  onSendPostToWorldChat?: (post: FeedPostRecord) => Promise<void>;
  onSendStoryReply?: (partnerId: string, text: string, story: UserStoryRecord) => Promise<void>;
  onServiceError: (err: unknown) => void;
  onSocialError: (err: unknown) => void;
  onOpenVerifyModal: () => void;
  onOpenProfile: (userId: string) => void;
  onOpenConfession?: (confessionId: string) => void;
  onOpenMarketplaceItem?: (itemId: string) => void;
  onStartPrivateMessage?: (userId: string) => void;
  onStartPrivateCall?: (member: ResolvedMemberProfile, withVideo: boolean) => void;
  onToggleFollow: (userId: string) => void;
  onReactionChanged: () => void;
  onCommentCreated: (comment: FeedCommentRecord) => void;
  onCommentDeleted: (commentId: string) => void;
  savedSourceIds?: Set<string>;
  savedCount?: number;
  onToggleSave?: (input: SaveItemInput) => void;
  onOpenSection?: (
    section:
      | 'confessions'
      | 'polls'
      | 'saved'
      | 'marketplace'
      | 'messages'
      | 'groups'
      | 'events'
      | 'tutoring',
  ) => void;
  composeTrigger?: number;
}

interface StagedAttachment {
  id: string;
  file: File;
  type: FeedMediaType;
  previewUrl: string | null;
}

interface LightboxState {
  images: { url: string; alt: string }[];
  index: number;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

const STORY_TONES: Array<{ id: StoryBackdropTone; label: string; bg: string }> = [
  { id: 'obsidian', label: 'Midnight', bg: 'from-zinc-950 via-zinc-900 to-black' },
  { id: 'crimson', label: 'Crimson', bg: 'from-[#4C0519] via-[#881337] to-zinc-950' },
  { id: 'cobalt', label: 'Messenger', bg: 'from-[#0A2540] via-[#1877F2] to-slate-950' },
  { id: 'emerald', label: 'Emerald', bg: 'from-emerald-950 via-emerald-800 to-zinc-950' },
  { id: 'plum', label: 'Plum', bg: 'from-[#2A1038] via-[#6B21A8] to-zinc-950' },
];

function getStoryBgClass(tone: StoryBackdropTone): string {
  return STORY_TONES.find((t) => t.id === tone)?.bg ?? STORY_TONES[0].bg;
}

function formatRelativeOrClock(isoDate: string): string {
  if (!isoDate) return 'Just now';
  try {
    const date = new Date(isoDate);
    const diffMs = Date.now() - date.getTime();
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return 'Just now';
    if (diffMin < 60) return `${diffMin}m`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h`;
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay < 7) return `${diffDay}d`;
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: date.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
    }).format(date);
  } catch {
    return 'Just now';
  }
}

function formatFullDateTime(isoDate: string): string {
  if (!isoDate) return 'Just now';
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(isoDate));
  } catch {
    return 'Just now';
  }
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatMarketplacePrice(price: number, currency: 'PHP' | 'USD'): string {
  if (!price || price <= 0) return 'Free';
  const symbol = currency === 'USD' ? '$' : '₱';
  const formatted = new Intl.NumberFormat('en-US', {
    maximumFractionDigits: price % 1 === 0 ? 0 : 2,
  }).format(price);
  return `${symbol}${formatted}`;
}

function AutoPlayVideo({ src, className }: { src: string; className?: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const blockedMutedRef = useRef(false);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;

    const tryPlay = () => {
      el.muted = false;
      el.volume = 1;
      const playPromise = el.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise
          .then(() => {
            blockedMutedRef.current = false;
          })
          .catch(() => {
            blockedMutedRef.current = true;
            el.muted = true;
            el.play().catch(() => {});
          });
      }
    };

    const handleFirstInteraction = () => {
      if (!blockedMutedRef.current || el.paused) return;
      el.muted = false;
      el.volume = 1;
      blockedMutedRef.current = false;
    };

    tryPlay();

    window.addEventListener('pointerdown', handleFirstInteraction, { passive: true });
    window.addEventListener('keydown', handleFirstInteraction, { passive: true });

    if (typeof IntersectionObserver === 'undefined') {
      return () => {
        window.removeEventListener('pointerdown', handleFirstInteraction);
        window.removeEventListener('keydown', handleFirstInteraction);
      };
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            tryPlay();
          } else {
            el.pause();
          }
        }
      },
      { threshold: 0.35 },
    );

    observer.observe(el);
    return () => {
      observer.disconnect();
      window.removeEventListener('pointerdown', handleFirstInteraction);
      window.removeEventListener('keydown', handleFirstInteraction);
    };
  }, [src]);

  return (
    <video
      ref={videoRef}
      src={src}
      autoPlay
      onPlay={(e) => {
        const video = e.currentTarget as HTMLVideoElement;
        video.muted = false;
        video.volume = 1;
        blockedMutedRef.current = false;
      }}
      loop
      playsInline
      controls
      preload="auto"
      className={className}
    />
  );
}

function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'U'
  );
}

function DocumentKindIcon({ kind }: { kind: 'pdf' | 'excel' | 'ppt' | 'word' | 'file' }) {
  if (kind === 'excel') return <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />;
  if (kind === 'ppt') return <Presentation className="w-4 h-4" aria-hidden="true" />;
  return <FileText className="w-4 h-4" aria-hidden="true" />;
}

function AvatarBadge({
  avatarUrl,
  name,
  size = 'md',
}: {
  avatarUrl: string | null;
  name: string;
  size?: 'xs' | 'sm' | 'md';
}) {
  const dim =
    size === 'xs'
      ? 'w-7 h-7'
      : size === 'sm'
        ? 'w-9 h-9'
        : 'w-10 h-10';
  const initialsSize = size === 'xs' ? 'text-[11px]' : 'text-xs';

  return (
    <UserAvatar
      src={avatarUrl}
      name={name}
      className={`${dim} border border-zinc-200 dark:border-zinc-700 shrink-0`}
      fallbackClassName="bg-gradient-to-br from-[#4C0519] to-[#881337] text-white font-semibold shrink-0"
      initialsClassName={initialsSize}
    />
  );
}

export function FeedView({
  user,
  displayName,
  avatarUrl,
  isOwner,
  isDeveloper = false,
  isVerified,
  verificationMap,
  membersMap,
  developerUserIds = [],
  readOnlyMode,
  blockedWords = [],
  featureFlags,
  follows,
  onlineUsers = [],
  reactions,
  comments,
  posts,
  stories = [],
  isLoading,
  isRefreshing,
  setupReason,
  errorBanner,
  filterMode,
  searchQuery,
  selectedPostId,
  onFilterChange,
  onSearchChange,
  onRefresh,
  onRetrySetup,
  onPostCreated,
  onPostDeleted,
  onStoryCreated,
  onStoryDeleted,
  onSendPostToDm,
  onSendPostToWorldChat,
  onSendStoryReply,
  onServiceError,
  onSocialError,
  onOpenVerifyModal,
  onOpenProfile,
  onOpenConfession,
  onOpenMarketplaceItem,
  onStartPrivateMessage,
  onStartPrivateCall,
  onToggleFollow,
  onReactionChanged,
  onCommentCreated,
  onCommentDeleted,
  savedSourceIds,
  savedCount = 0,
  onToggleSave,
  onOpenSection,
  composeTrigger = 0,
  confessions = [],
  marketplaceItems = [],
  contentPolicies = DEFAULT_CONTENT_POLICIES,
  requireVerifiedToPost = false,
  pinnedFeedPostId = null,
  onTogglePinPost,
}: FeedViewProps) {
  const { showToast } = useToast();
  const { safety, toggleBlockUser, toggleMuteUser } = useUserSafety(user.id);
  const blockedSet = useMemo(() => new Set(safety.blockedUserIds), [safety.blockedUserIds]);
  const mutedSet = useMemo(() => new Set(safety.mutedUserIds), [safety.mutedUserIds]);

  const isFeedWriteLocked =
    !isOwner &&
    (Boolean(readOnlyMode?.enabled) ||
      featureFlags?.feedPosting === false ||
      (Boolean(requireVerifiedToPost) && !isVerified));
  const canPostAnonymously = isOwner || featureFlags?.anonymousPosting !== false;
  const canUploadMedia = isOwner || featureFlags?.mediaUploads !== false;
  const showLinkPreviews = featureFlags?.linkPreviews !== false;
  const canSavePosts = featureFlags?.savedPosts !== false;

  // Separate Public vs Anonymous Dashboard state + smooth transition state
  const { anonNickname, hasAnonNickname } = useAnonymousNickname(user);
  const [feedSpace, setFeedSpace] = useState<'public' | 'anonymous'>(() =>
    canPostAnonymously &&
    safety.privacy.anonymousByDefault &&
    hasConfiguredAnonNickname(user.id, user)
      ? 'anonymous'
      : 'public',
  );
  const [spaceTransitionTo, setSpaceTransitionTo] = useState<'public' | 'anonymous' | null>(null);
  const [anonModalState, setAnonModalState] = useState<{
    open: boolean;
    isFirstTime: boolean;
    onSavedCallback?: (nickname: string) => void;
  } | null>(null);
  const [inspectingReactionsPostId, setInspectingReactionsPostId] = useState<string | null>(null);
  const [reactionFilterTab, setReactionFilterTab] = useState<'all' | FeedReactionType>('all');
  const isAnonSpace = canPostAnonymously && feedSpace === 'anonymous';

  const [sortMode, setSortMode] = useState<'latest' | 'trending'>('latest');
  const [visibleCount, setVisibleCount] = useState(10);
  const [caption, setCaption] = useState('');
  const [composerCursor, setComposerCursor] = useState<number | null>(null);
  const [dismissedComposerUrls, setDismissedComposerUrls] = useState<string[]>([]);
  const [dismissedPreviewsMap, setDismissedPreviewsMap] = useState<Record<string, string[]>>(() =>
    readDismissedPreviewsMap(),
  );
  const [drafts, setDrafts] = useState<FeedDraftItem[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(`onewall_feed_drafts_${user.id}`);
      return raw ? (JSON.parse(raw) as FeedDraftItem[]) : [];
    } catch {
      return [];
    }
  });
  const [showDraftsDrawer, setShowDraftsDrawer] = useState(false);

  const [attachments, setAttachments] = useState<StagedAttachment[]>([]);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [composerHighlight, setComposerHighlight] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [uploadProgressText, setUploadProgressText] = useState<string | null>(null);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingPostId, setDeletingPostId] = useState<string | null>(null);
  const [openMenuPostId, setOpenMenuPostId] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<ReportTargetRequest | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);
  const [copiedPostId, setCopiedPostId] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [imageOrientations, setImageOrientations] = useState<
    Record<string, 'portrait' | 'landscape'>
  >({});

  const [openPickerPostId, setOpenPickerPostId] = useState<string | null>(null);
  const [openCommentsByPost, setOpenCommentsByPost] = useState<Record<string, boolean>>({});
  const [commentDraftByPost, setCommentDraftByPost] = useState<Record<string, string>>({});
  const [activeCommentMentionPostId, setActiveCommentMentionPostId] = useState<string | null>(null);
  const [commentAnonByPost, setCommentAnonByPost] = useState<Record<string, boolean>>({});
  const [sendingCommentPostId, setSendingCommentPostId] = useState<string | null>(null);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);
  const [busyReactionPostId, setBusyReactionPostId] = useState<string | null>(null);
  const [socialNotice, setSocialNotice] = useState<string | null>(null);
  const [replyingToCommentIdByPost, setReplyingToCommentIdByPost] = useState<Record<string, string | null>>({});
  const [replyingToLabelByPost, setReplyingToLabelByPost] = useState<Record<string, string>>({});
  const [replyDraftByPost, setReplyDraftByPost] = useState<Record<string, string>>({});
  const [replyAnonByPost, setReplyAnonByPost] = useState<Record<string, boolean>>({});
  const [activeReplyMentionCommentId, setActiveReplyMentionCommentId] = useState<string | null>(null);
  const [expandedReplyThreadsByComment, setExpandedReplyThreadsByComment] = useState<Record<string, boolean>>({});

  // Facebook "My Story" state
  const [stagedStory, setStagedStory] = useState<{
    file: File;
    previewUrl: string;
    mediaType: 'image' | 'video';
  } | null>(null);
  const [storyCaption, setStoryCaption] = useState('');
  const [storyTone, setStoryTone] = useState<StoryBackdropTone>('obsidian');
  const [isPublishingStory, setIsPublishingStory] = useState(false);
  const [storyUploadPercent, setStoryUploadPercent] = useState<number | null>(null);
  const [storyError, setStoryError] = useState<string | null>(null);
  const [viewerState, setViewerState] = useState<{
    groupIndex: number;
    storyIndex: number;
  } | null>(null);
  const [storyProgress, setStoryProgress] = useState(0);
  const [isStoryPaused, setIsStoryPaused] = useState(false);
  const [isStoryMuted, setIsStoryMuted] = useState(false);
  const [storyReplyText, setStoryReplyText] = useState('');
  const [isSendingStoryReply, setIsSendingStoryReply] = useState(false);
  const [storyReplyNotice, setStoryReplyNotice] = useState<string | null>(null);
  const [deletingStoryId, setDeletingStoryId] = useState<string | null>(null);
  const [storyViewsByStoryId, setStoryViewsByStoryId] = useState<
    Record<string, StoryViewRecord[]>
  >({});
  const [showStoryViewersSheet, setShowStoryViewersSheet] = useState(false);
  const [isLoadingStoryViewers, setIsLoadingStoryViewers] = useState(false);
  const [isStoryArchiveOpen, setIsStoryArchiveOpen] = useState(false);

  // Facebook Share Modal state
  const [sharePost, setSharePost] = useState<FeedPostRecord | null>(null);
  const [shareQuote, setShareQuote] = useState('');
  const [isSharingToFeed, setIsSharingToFeed] = useState(false);
  const [shareMemberQuery, setShareMemberQuery] = useState('');
  const [sendingShareTargetId, setSendingShareTargetId] = useState<string | null>(null);
  const [sentShareTargets, setSentShareTargets] = useState<Record<string, boolean>>({});
  const [shareError, setShareError] = useState<string | null>(null);
  const [copiedPictureUrl, setCopiedPictureUrl] = useState<string | null>(null);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const storyFileInputRef = useRef<HTMLInputElement>(null);
  const storyVideoRef = useRef<HTMLVideoElement>(null);
  const recordedStoryViewIdsRef = useRef<Set<string>>(new Set());
  const videoInputRef = useRef<HTMLInputElement>(null);
  const documentInputRef = useRef<HTMLInputElement>(null);
  const composerInputRef = useRef<HTMLTextAreaElement>(null);
  const attachmentsRef = useRef<StagedAttachment[]>([]);
  const postRefs = useRef<Record<string, HTMLElement | null>>({});
  const replyInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null);
  const dragCounterRef = useRef(0);
  const reactionHoverTimerRef = useRef<number | null>(null);
  const feedScrollRef = useRef<HTMLDivElement>(null);
  const composerFormRef = useRef<HTMLFormElement>(null);

  attachmentsRef.current = attachments;

  useEffect(() => {
    if (!composeTrigger) return;
    setComposerHighlight(true);
    const scrollTimer = window.setTimeout(() => {
      if (composerFormRef.current) {
        composerFormRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else {
        feedScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      }
      composerInputRef.current?.focus();
    }, 80);
    const clearTimer = window.setTimeout(() => {
      setComposerHighlight(false);
    }, 1500);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [composeTrigger]);

  const handleCopyFeedPicture = (url: string, label?: string) => {
    void copyPictureToClipboard(url, label).then((res) => {
      if (res.ok) {
        setCopiedPictureUrl(url);
        window.setTimeout(() => {
          setCopiedPictureUrl((prev) => (prev === url ? null : prev));
        }, 1800);
        showToast({
          type: 'success',
          title: 'Picture copied',
          message: 'Paste it in any chat message to send.',
        });
      } else {
        showToast({
          type: 'error',
          title: 'Could not copy picture',
        });
      }
    });
  };

  // Persist drafts to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(`onewall_feed_drafts_${user.id}`, JSON.stringify(drafts));
    } catch {
      // Ignore storage quota errors
    }
  }, [drafts, user.id]);

  // Close post menus on outside pointerdown
  useEffect(() => {
    if (!openMenuPostId) return;
    const handler = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-post-menu-root]')) return;
      setOpenMenuPostId(null);
    };
    document.addEventListener('pointerdown', handler);
    return () => document.removeEventListener('pointerdown', handler);
  }, [openMenuPostId]);

  const composerUrls = useMemo(() => extractUniqueUrls(caption, 4), [caption]);
  const visibleComposerUrls = useMemo(
    () => composerUrls.filter((u) => !dismissedComposerUrls.includes(u)),
    [composerUrls, dismissedComposerUrls],
  );
  const composerMention = useMemo(
    () => findMentionQuery(caption, composerCursor),
    [caption, composerCursor],
  );

  // Separate non-anonymous and anonymous posts + filter out blocked/muted authors
  const publicPosts = useMemo(
    () =>
      posts.filter(
        (p) =>
          !p.is_anonymous &&
          p.author_name !== 'Anonymous' &&
          !blockedSet.has(p.user_id) &&
          !mutedSet.has(p.user_id),
      ),
    [posts, blockedSet, mutedSet],
  );
  const anonPosts = useMemo(
    () =>
      posts.filter(
        (p) =>
          (Boolean(p.is_anonymous) || p.author_name === 'Anonymous') &&
          !blockedSet.has(p.user_id) &&
          !mutedSet.has(p.user_id),
      ),
    [posts, blockedSet, mutedSet],
  );
  const activeSpacePosts = isAnonSpace ? anonPosts : publicPosts;

  const applyFeedSpaceSwitch = (nextSpace: 'public' | 'anonymous') => {
    if (nextSpace === feedSpace) return;
    setSpaceTransitionTo(nextSpace);
    window.setTimeout(() => {
      setFeedSpace(nextSpace);
      onFilterChange('all');
      setConfirmDeleteId(null);
      setOpenPickerPostId(null);
      feedScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    }, 170);
    window.setTimeout(() => {
      setSpaceTransitionTo(null);
    }, 680);
  };

  const switchFeedSpace = (nextSpace: 'public' | 'anonymous') => {
    if (nextSpace === feedSpace) return;
    if (nextSpace === 'anonymous' && !hasConfiguredAnonNickname(user.id, user)) {
      setAnonModalState({
        open: true,
        isFirstTime: true,
        onSavedCallback: () => applyFeedSpaceSwitch('anonymous'),
      });
      return;
    }
    applyFeedSpaceSwitch(nextSpace);
  };

  const ensureAnonNicknameThen = (callback: (nickname: string) => void) => {
    if (hasConfiguredAnonNickname(user.id, user)) {
      callback(getStoredAnonNickname(user.id, user) || anonNickname);
      return;
    }
    setAnonModalState({
      open: true,
      isFirstTime: true,
      onSavedCallback: callback,
    });
  };

  const resolveAnonDisplayLabel = (rawName: string, isOwnItem: boolean): string => {
    if (isOwnItem) {
      const stored = getStoredAnonNickname(user.id, user) || anonNickname;
      if (stored) return stored;
    }
    const trimmed = rawName.trim();
    if (trimmed && trimmed !== 'Anonymous') return trimmed;
    return 'Anonymous';
  };

  const resolvePublicAuthor = (
    authorUserId: string,
    rawName?: string | null,
    rawAvatar?: string | null,
  ): { name: string; avatar: string | null } => {
    if (authorUserId && authorUserId === user.id) {
      return {
        name: displayName,
        avatar: avatarUrl ?? null,
      };
    }
    const member = authorUserId ? membersMap?.[authorUserId] : undefined;
    return {
      name: member?.display_name?.trim() || rawName?.trim() || 'Member',
      avatar: member?.avatar_url || rawAvatar || null,
    };
  };

  const postsById = useMemo(() => {
    const map = new Map<string, FeedPostRecord>();
    for (const p of posts) {
      map.set(p.id, p);
    }
    return map;
  }, [posts]);

  // Auto-open anonymous dashboard if selectedPostId points to an anonymous post
  useEffect(() => {
    if (!selectedPostId) return;
    const found = posts.find((p) => p.id === selectedPostId);
    if (found) {
      const postIsAnon = Boolean(found.is_anonymous) || found.author_name === 'Anonymous';
      if (postIsAnon && feedSpace !== 'anonymous') {
        setFeedSpace('anonymous');
      } else if (!postIsAnon && feedSpace !== 'public') {
        setFeedSpace('public');
      }
    }
  }, [selectedPostId, posts, feedSpace]);

  const myFollowingIds = useMemo(
    () => new Set(follows.filter((f) => f.follower_id === user.id).map((f) => f.following_id)),
    [follows, user.id],
  );
  const myFollowerIds = useMemo(
    () => new Set(follows.filter((f) => f.following_id === user.id).map((f) => f.follower_id)),
    [follows, user.id],
  );

  const [memoryDismissed, setMemoryDismissed] = useState(false);

  const onThisDayMemory = useMemo(() => {
    const now = new Date();
    const todayMonth = now.getMonth();
    const todayDate = now.getDate();
    const todayYear = now.getFullYear();

    const myPublic = posts.filter(
      (p) =>
        p.user_id === user.id &&
        !p.is_anonymous &&
        p.author_name !== 'Anonymous' &&
        !isStoryPost(p) &&
        Boolean(p.created_at),
    );

    const exactYearMatch = myPublic.find((p) => {
      const d = new Date(p.created_at);
      return (
        d.getFullYear() < todayYear &&
        d.getMonth() === todayMonth &&
        d.getDate() === todayDate
      );
    });
    if (exactYearMatch) {
      const yearsAgo = todayYear - new Date(exactYearMatch.created_at).getFullYear();
      return {
        post: exactYearMatch,
        label: `${yearsAgo} ${yearsAgo === 1 ? 'year' : 'years'} ago today`,
      };
    }

    const monthlyMatch = myPublic.find((p) => {
      const d = new Date(p.created_at);
      const ageDays = (now.getTime() - d.getTime()) / 86400000;
      return ageDays >= 20 && d.getDate() === todayDate;
    });
    if (monthlyMatch) {
      return {
        post: monthlyMatch,
        label: `Throwback from ${new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric' }).format(new Date(monthlyMatch.created_at))}`,
      };
    }

    return null;
  }, [posts, user.id]);

  const activeContacts = useMemo(
    () => onlineUsers.filter((u) => u.user_id && u.user_id !== user.id).slice(0, 12),
    [onlineUsers, user.id],
  );

  // Group 24h stories by author (Own "My Story" first)
  const storyGroups = useMemo<StoryAuthorGroup[]>(() => {
    const nowMs = Date.now();
    const map = new Map<string, StoryAuthorGroup>();
    for (const story of stories) {
      if (!story.media_url) continue;
      if (new Date(story.expires_at).getTime() <= nowMs) continue;
      const existing = map.get(story.user_id);
      if (existing) {
        existing.stories.push(story);
        if (new Date(story.created_at).getTime() > new Date(existing.latest_at).getTime()) {
          existing.latest_at = story.created_at;
        }
      } else {
        const resolved = resolvePublicAuthor(
          story.user_id,
          story.author_name,
          story.author_avatar,
        );
        map.set(story.user_id, {
          user_id: story.user_id,
          author_name: resolved.name,
          author_avatar: resolved.avatar ?? '',
          author_is_owner: story.author_is_owner,
          author_is_verified: story.author_is_verified,
          stories: [story],
          latest_at: story.created_at,
        });
      }
    }
    const groups = Array.from(map.values()).map((g) => ({
      ...g,
      stories: [...g.stories].sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
      ),
    }));
    groups.sort((a, b) => {
      if (a.user_id === user.id) return -1;
      if (b.user_id === user.id) return 1;
      return new Date(b.latest_at).getTime() - new Date(a.latest_at).getTime();
    });
    return groups;
  }, [stories, user.id, displayName, avatarUrl, membersMap]);

  const storyGroupIndexByUserId = useMemo(() => {
    const map = new Map<string, number>();
    storyGroups.forEach((group, idx) => {
      map.set(group.user_id, idx);
    });
    return map;
  }, [storyGroups]);

  const reactionsByPostId = useMemo(() => {
    const map: Record<string, FeedReactionRecord[]> = {};
    for (const r of reactions) {
      if (!map[r.post_id]) map[r.post_id] = [];
      map[r.post_id].push(r);
    }
    return map;
  }, [reactions]);

  const commentsByPostId = useMemo(() => {
    const map: Record<string, FeedCommentRecord[]> = {};
    for (const c of comments) {
      if (!map[c.post_id]) map[c.post_id] = [];
      map[c.post_id].push(c);
    }
    return map;
  }, [comments]);

  useEffect(() => {
    return () => {
      for (const item of attachmentsRef.current) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      if (stagedStory?.previewUrl) URL.revokeObjectURL(stagedStory.previewUrl);
    };
  }, [stagedStory]);

  useEffect(() => {
    if (!selectedPostId) return;
    const node = postRefs.current[selectedPostId];
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [selectedPostId, activeSpacePosts.length]);

  useEffect(() => {
    if (!lightbox) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setLightbox(null);
      } else if (event.key === 'ArrowRight') {
        setLightbox((prev) =>
          prev ? { ...prev, index: (prev.index + 1) % prev.images.length } : null,
        );
      } else if (event.key === 'ArrowLeft') {
        setLightbox((prev) =>
          prev
            ? { ...prev, index: (prev.index - 1 + prev.images.length) % prev.images.length }
            : null,
        );
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightbox]);

  useEffect(() => {
    if (!openPickerPostId) return;
    const handleOutside = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-reaction-picker-root]')) return;
      setOpenPickerPostId(null);
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenPickerPostId(null);
    };
    document.addEventListener('pointerdown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [openPickerPostId]);

  useEffect(() => {
    return () => {
      if (reactionHoverTimerRef.current) {
        window.clearTimeout(reactionHoverTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!inspectingReactionsPostId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setInspectingReactionsPostId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inspectingReactionsPostId]);

  // Story Viewer Auto-Advance Timer (5s per slide)
  const activeViewerGroup = viewerState ? storyGroups[viewerState.groupIndex] ?? null : null;
  const activeViewerStory = activeViewerGroup
    ? activeViewerGroup.stories[viewerState?.storyIndex ?? 0] ?? null
    : null;

  const ownActiveStories = useMemo(
    () => stories.filter((s) => s.user_id === user.id),
    [stories, user.id],
  );

  useEffect(() => {
    if (ownActiveStories.length === 0) return;
    let active = true;
    const refreshOwnViews = () => {
      void fetchMyStoryViewsSummary(ownActiveStories, user.id).then((summary) => {
        if (!active) return;
        setStoryViewsByStoryId((prev) => ({ ...prev, ...summary }));
      });
    };
    refreshOwnViews();
    const unsub = subscribeToStoryViews(() => {
      refreshOwnViews();
    });
    return () => {
      active = false;
      unsub();
    };
  }, [ownActiveStories, user.id]);

  useEffect(() => {
    if (!viewerState || !activeViewerStory) {
      setShowStoryViewersSheet(false);
      return;
    }

    if (activeViewerStory.user_id !== user.id) {
      if (!recordedStoryViewIdsRef.current.has(activeViewerStory.id)) {
        recordedStoryViewIdsRef.current.add(activeViewerStory.id);
        void recordStoryView({
          story: activeViewerStory,
          viewerId: user.id,
          viewerName: displayName,
          viewerAvatar: avatarUrl ?? '',
          viewerIsOwner: isOwner,
          viewerIsVerified: isVerified,
        });
      }
      return;
    }

    let active = true;
    setIsLoadingStoryViewers(true);
    void fetchStoryViewers(activeViewerStory.id, activeViewerStory.user_id, user.id)
      .then((viewers) => {
        if (!active) return;
        setStoryViewsByStoryId((prev) => ({
          ...prev,
          [activeViewerStory.id]: viewers,
        }));
      })
      .finally(() => {
        if (active) setIsLoadingStoryViewers(false);
      });
    return () => {
      active = false;
    };
  }, [
    viewerState,
    activeViewerStory?.id,
    activeViewerStory?.user_id,
    user.id,
    displayName,
    avatarUrl,
    isOwner,
    isVerified,
  ]);

  const activeViewerIsVideo = isVideoStory(activeViewerStory);

  useEffect(() => {
    setStoryProgress(0);
  }, [activeViewerStory?.id]);

  useEffect(() => {
    if (!viewerState || !activeViewerStory || !activeViewerIsVideo) return;
    const video = storyVideoRef.current;
    if (!video) return;
    video.muted = isStoryMuted;
    if (isStoryPaused || showStoryViewersSheet) {
      video.pause();
      return;
    }
    const playPromise = video.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        if (!video.muted) {
          video.muted = true;
          setIsStoryMuted(true);
          void video.play().catch(() => {});
        }
      });
    }
  }, [
    viewerState,
    activeViewerStory?.id,
    activeViewerIsVideo,
    isStoryPaused,
    showStoryViewersSheet,
    isStoryMuted,
  ]);

  useEffect(() => {
    if (!viewerState || !activeViewerStory || activeViewerIsVideo || isStoryPaused || showStoryViewersSheet) return;
    setStoryProgress(0);
    const durationMs = 5500;
    const tickMs = 50;
    const step = (tickMs / durationMs) * 100;
    const timer = window.setInterval(() => {
      setStoryProgress((prev) => {
        const next = prev + step;
        if (next >= 100) {
          window.clearInterval(timer);
          setViewerState((cur) => {
            if (!cur) return null;
            const grp = storyGroups[cur.groupIndex];
            if (!grp) return null;
            if (cur.storyIndex + 1 < grp.stories.length) {
              return { groupIndex: cur.groupIndex, storyIndex: cur.storyIndex + 1 };
            }
            if (cur.groupIndex + 1 < storyGroups.length) {
              return { groupIndex: cur.groupIndex + 1, storyIndex: 0 };
            }
            return null;
          });
          return 0;
        }
        return next;
      });
    }, tickMs);
    return () => window.clearInterval(timer);
  }, [viewerState, activeViewerStory?.id, activeViewerIsVideo, isStoryPaused, showStoryViewersSheet, storyGroups]);

  const stepStory = (dir: 'prev' | 'next') => {
    setStoryProgress(0);
    setShowStoryViewersSheet(false);
    setViewerState((cur) => {
      if (!cur) return null;
      const grp = storyGroups[cur.groupIndex];
      if (!grp) return null;
      if (dir === 'next') {
        if (cur.storyIndex + 1 < grp.stories.length) {
          return { groupIndex: cur.groupIndex, storyIndex: cur.storyIndex + 1 };
        }
        if (cur.groupIndex + 1 < storyGroups.length) {
          return { groupIndex: cur.groupIndex + 1, storyIndex: 0 };
        }
        return null;
      } else {
        if (cur.storyIndex > 0) {
          return { groupIndex: cur.groupIndex, storyIndex: cur.storyIndex - 1 };
        }
        if (cur.groupIndex > 0) {
          const prevGrp = storyGroups[cur.groupIndex - 1];
          return {
            groupIndex: cur.groupIndex - 1,
            storyIndex: Math.max(0, prevGrp.stories.length - 1),
          };
        }
        return { groupIndex: 0, storyIndex: 0 };
      }
    });
  };

  const latestFourConfessions = useMemo(() => {
    const chronological = [...confessions].sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
    );
    const numbered = chronological.map((item, idx) => ({
      ...item,
      displayNumber: item.confession_number > 0 ? item.confession_number : idx + 1,
    }));
    return numbered
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, 4);
  }, [confessions]);

  const filesPostsCount = useMemo(
    () =>
      activeSpacePosts.filter((p) => {
        const { repost } = parseFeedRepostCaption(p.caption);
        const media = p.media.length > 0 ? p.media : (repost?.media ?? []);
        return media.some((m) => m.type === 'document');
      }).length,
    [activeSpacePosts],
  );

  const myPostsCount = useMemo(
    () => activeSpacePosts.filter((p) => p.user_id === user.id).length,
    [activeSpacePosts, user.id],
  );

  const latestFourMarketplace = useMemo(() => {
    return [...marketplaceItems]
      .filter((item) => !blockedSet.has(item.user_id))
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .slice(0, 4);
  }, [marketplaceItems, blockedSet]);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = activeSpacePosts.filter((post) => {
      const { quote, repost } = parseFeedRepostCaption(post.caption);
      const effectiveMedia = post.media.length > 0 ? post.media : (repost?.media ?? []);
      if (filterMode === 'photos' && !effectiveMedia.some((m) => m.type === 'image')) {
        return false;
      }
      if (filterMode === 'videos' && !effectiveMedia.some((m) => m.type === 'video')) {
        return false;
      }
      if (filterMode === 'files' && !effectiveMedia.some((m) => m.type === 'document')) {
        return false;
      }
      if (filterMode === 'mine' && post.user_id !== user.id) {
        return false;
      }
      if (!q) return true;
      const isAnonPost = Boolean(post.is_anonymous) || post.author_name === 'Anonymous';
      const searchableAuthor = isAnonPost
        ? `${resolveAnonDisplayLabel(post.author_name, post.user_id === user.id).toLowerCase()} anonymous`
        : resolvePublicAuthor(post.user_id, post.author_name, post.author_avatar).name.toLowerCase();
      const memberUsername = isAnonPost
        ? ''
        : (membersMap?.[post.user_id]?.username || '').toLowerCase();
      const liveRepostOrig = repost ? postsById.get(repost.id) : undefined;
      const repostAuthor = repost
        ? repost.isAnonymous
          ? `${resolveAnonDisplayLabel(liveRepostOrig?.author_name || repost.author, Boolean(liveRepostOrig && liveRepostOrig.user_id === user.id)).toLowerCase()} anonymous`
          : resolvePublicAuthor(repost.userId, liveRepostOrig?.author_name || repost.author, repost.avatar).name.toLowerCase()
        : '';
      const repostCaption = repost?.caption.toLowerCase() ?? '';
      return (
        quote.toLowerCase().includes(q) ||
        repostCaption.includes(q) ||
        repostAuthor.includes(q) ||
        searchableAuthor.includes(q) ||
        (memberUsername && (`@${memberUsername}`.includes(q) || memberUsername.includes(q))) ||
        effectiveMedia.some((m) => m.name.toLowerCase().includes(q))
      );
    });

    let ordered = list;
    if (sortMode === 'trending') {
      const nowMs = Date.now();
      ordered = [...list].sort((a, b) => {
        const aReact = (reactionsByPostId[a.id] ?? []).length;
        const bReact = (reactionsByPostId[b.id] ?? []).length;
        const aComm = (commentsByPostId[a.id] ?? []).length;
        const bComm = (commentsByPostId[b.id] ?? []).length;
        const aHours = Math.max(0.2, (nowMs - new Date(a.created_at).getTime()) / 3_600_000);
        const bHours = Math.max(0.2, (nowMs - new Date(b.created_at).getTime()) / 3_600_000);
        const aScore = (aReact * 2 + aComm * 3 + 1) / Math.pow(aHours + 2, 1.35);
        const bScore = (bReact * 2 + bComm * 3 + 1) / Math.pow(bHours + 2, 1.35);
        return bScore - aScore;
      });
    }

    if (pinnedFeedPostId) {
      const pinnedIdx = ordered.findIndex((p) => p.id === pinnedFeedPostId);
      if (pinnedIdx > 0) {
        const next = [...ordered];
        const [pinnedItem] = next.splice(pinnedIdx, 1);
        next.unshift(pinnedItem);
        ordered = next;
      }
    }

    return ordered;
  }, [
    activeSpacePosts,
    filterMode,
    searchQuery,
    user.id,
    membersMap,
    sortMode,
    reactionsByPostId,
    commentsByPostId,
    pinnedFeedPostId,
  ]);

  const paginatedPosts = useMemo(
    () => filteredPosts.slice(0, visibleCount),
    [filteredPosts, visibleCount],
  );
  const hasMorePosts = paginatedPosts.length < filteredPosts.length;

  useEffect(() => {
    setVisibleCount(10);
  }, [filterMode, searchQuery, feedSpace, sortMode]);

  useEffect(() => {
    const sentinel = loadMoreSentinelRef.current;
    if (!sentinel || !hasMorePosts || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleCount((prev) => Math.min(filteredPosts.length, prev + 8));
        }
      },
      { rootMargin: '220px' },
    );
    obs.observe(sentinel);
    return () => obs.disconnect();
  }, [hasMorePosts, filteredPosts.length]);

  const shareableMembers = useMemo(() => {
    const q = shareMemberQuery.trim().toLowerCase();
    return Object.values(membersMap ?? {})
      .filter((m) => m.user_id !== user.id)
      .filter((m) => {
        if (!q) return true;
        return (
          m.display_name.toLowerCase().includes(q) || m.username.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.is_online !== b.is_online) return a.is_online ? -1 : 1;
        return a.display_name.localeCompare(b.display_name);
      });
  }, [membersMap, user.id, shareMemberQuery]);

  function addFilesToComposer(fileList: FileList | File[]) {
    if (!canUploadMedia) {
      setComposerError('Media uploads are currently disabled by Admin.');
      return;
    }
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    setComposerError(null);
    const availableSlots = MAX_FEED_MEDIA_COUNT - attachments.length;
    if (availableSlots <= 0) {
      setComposerError(`You can attach up to ${MAX_FEED_MEDIA_COUNT} pictures or files per post.`);
      return;
    }

    const accepted: StagedAttachment[] = [];
    for (const file of incoming) {
      if (accepted.length >= availableSlots) {
        setComposerError(`Maximum ${MAX_FEED_MEDIA_COUNT} pictures or files per post reached.`);
        break;
      }

      const check = validateFeedFile(file);
      if ('error' in check) {
        setComposerError(check.error);
        continue;
      }

      const previewUrl = check.type === 'document' ? null : URL.createObjectURL(file);
      const id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

      accepted.push({
        id,
        file,
        type: check.type,
        previewUrl,
      });
    }

    if (accepted.length > 0) {
      setAttachments((prev) => [...prev, ...accepted]);
    }
  }

  function handleRemoveAttachment(id: string) {
    setAttachments((prev) => {
      const target = prev.find((a) => a.id === id);
      if (target?.previewUrl) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((a) => a.id !== id);
    });
    setComposerError(null);
  }

  function handleClearAllAttachments() {
    for (const item of attachments) {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
    }
    setAttachments([]);
    setComposerError(null);
  }

  function handlePasteFiles(event: React.ClipboardEvent<HTMLTextAreaElement>) {
    const items = event.clipboardData?.files;
    if (items && items.length > 0) {
      event.preventDefault();
      addFilesToComposer(items);
    }
  }

  function handleDragEnter(event: React.DragEvent<HTMLFormElement>) {
    if (!canUploadMedia) return;
    if (event.dataTransfer?.types?.includes('Files')) {
      event.preventDefault();
      dragCounterRef.current += 1;
      setIsDragging(true);
    }
  }

  function handleDragOver(event: React.DragEvent<HTMLFormElement>) {
    if (!canUploadMedia) return;
    if (event.dataTransfer?.types?.includes('Files')) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
      if (!isDragging) setIsDragging(true);
    }
  }

  function handleDragLeave(event: React.DragEvent<HTMLFormElement>) {
    if (!canUploadMedia || !event.dataTransfer?.types?.includes('Files')) return;
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) {
      setIsDragging(false);
    }
  }

  function handleDrop(event: React.DragEvent<HTMLFormElement>) {
    event.preventDefault();
    dragCounterRef.current = 0;
    setIsDragging(false);
    if (!canUploadMedia) {
      setComposerError('Media uploads are currently disabled by Admin.');
      return;
    }
    if (event.dataTransfer?.files?.length) {
      addFilesToComposer(event.dataTransfer.files);
    }
  }

  function handleSaveDraft() {
    const cleanCaption = caption.trim();
    if (!cleanCaption) {
      showToast({ type: 'info', title: 'Write something first to save a draft' });
      return;
    }
    const newDraft: FeedDraftItem = {
      id:
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `draft-${Date.now()}`,
      caption: cleanCaption,
      isAnon: isAnonSpace,
      updatedAt: new Date().toISOString(),
    };
    setDrafts((prev) => [newDraft, ...prev].slice(0, 15));
    setCaption('');
    setDismissedComposerUrls([]);
    showToast({ type: 'success', title: 'Saved to Drafts' });
  }

  function handleRestoreDraft(draft: FeedDraftItem) {
    setCaption(draft.caption);
    if (draft.isAnon && feedSpace !== 'anonymous') {
      setFeedSpace('anonymous');
    } else if (!draft.isAnon && feedSpace !== 'public') {
      setFeedSpace('public');
    }
    setDrafts((prev) => prev.filter((d) => d.id !== draft.id));
    setShowDraftsDrawer(false);
    composerInputRef.current?.focus();
    showToast({ type: 'info', title: 'Draft loaded into composer' });
  }

  function handleDeleteDraft(id: string) {
    setDrafts((prev) => prev.filter((d) => d.id !== id));
    showToast({ type: 'info', title: 'Draft deleted' });
  }

  async function handlePublishPost(event: React.FormEvent) {
    event.preventDefault();
    if (isPublishing) return;

    if (isFeedWriteLocked) {
      const msg = readOnlyMode?.enabled
        ? readOnlyMode.message || 'Community is currently in read-only mode.'
        : requireVerifiedToPost && !isVerified
          ? 'Verified account required by Admin to publish posts.'
          : 'Feed posting is temporarily disabled by Admin.';
      setComposerError(msg);
      showToast({ type: 'warning', title: 'Posting locked', message: msg });
      return;
    }

    const cleanCaption = caption.trim();
    if (!cleanCaption && attachments.length === 0) {
      setComposerError('Write something or attach a picture, video, or document to post.');
      return;
    }

    if (!isOwner && cleanCaption.length > contentPolicies.maxPostLength) {
      const msg = `Post exceeds maximum length of ${contentPolicies.maxPostLength} characters (${cleanCaption.length}).`;
      setComposerError(msg);
      showToast({ type: 'warning', title: 'Post too long', message: msg });
      return;
    }

    if (!isOwner && contentPolicies.blockExternalLinks && cleanCaption && containsExternalUrl(cleanCaption)) {
      const msg = 'External links in posts are currently blocked by Admin.';
      setComposerError(msg);
      showToast({ type: 'warning', title: 'External links blocked', message: msg });
      return;
    }

    if (!isOwner && cleanCaption && blockedWords.length > 0) {
      const blockedMatch = findBlockedWordMatch(cleanCaption, blockedWords);
      if (blockedMatch) {
        const msg = `Post blocked by keyword filter ("${blockedMatch}").`;
        setComposerError(msg);
        showToast({ type: 'warning', title: 'Keyword blocked', message: msg });
        return;
      }
    }

    if (!isOwner && contentPolicies.feedPostCooldownSeconds > 0) {
      const cooldown = checkRateLimit(
        `feed-cooldown:${user.id}`,
        1,
        contentPolicies.feedPostCooldownSeconds * 1000,
      );
      if (!cooldown.allowed) {
        const msg = `Feed cooldown active (${contentPolicies.feedPostCooldownSeconds}s). Please wait ${cooldown.waitSeconds}s.`;
        setComposerError(msg);
        showToast({ type: 'warning', title: 'Cooldown active', message: msg });
        return;
      }
    }

    const rate = checkRateLimit(`feed-post:${user.id}`, 5, 60_000);
    if (!rate.allowed) {
      const msg = `Posting too fast. Please wait ${rate.waitSeconds}s before posting again.`;
      setComposerError(msg);
      showToast({ type: 'warning', title: 'Slow down', message: msg });
      return;
    }

    if (!contentPolicies.disableDuplicateSpamGuard && cleanCaption && checkDuplicateSpam(user.id, cleanCaption)) {
      const msg = 'Duplicate spam detected. Please wait or edit your post before sending again.';
      setComposerError(msg);
      showToast({ type: 'warning', title: 'Spam protection', message: msg });
      return;
    }

    if (isAnonSpace && !hasConfiguredAnonNickname(user.id, user)) {
      setAnonModalState({
        open: true,
        isFirstTime: true,
        onSavedCallback: (savedNick) => {
          void executePublishPost(savedNick);
        },
      });
      return;
    }

    await executePublishPost();
  }

  async function executePublishPost(overrideAnonName?: string) {
    if (isPublishing) return;
    const cleanCaption = caption.trim();
    if (!cleanCaption && attachments.length === 0) {
      setComposerError('Write something or attach a picture, video, or document to post.');
      return;
    }

    setIsPublishing(true);
    setComposerError(null);

    try {
      let uploadedMedia = [] as Awaited<ReturnType<typeof uploadFeedMediaFiles>>;

      if (attachments.length > 0) {
        setUploadProgressText(`Uploading 0 / ${attachments.length}...`);
        uploadedMedia = await uploadFeedMediaFiles(
          user.id,
          attachments.map((item) => item.file),
          (done, total, currentFilePercent) => {
            if (done < total) {
              const pctLabel =
                total === 1 && typeof currentFilePercent === 'number' && currentFilePercent > 0
                  ? ` (${currentFilePercent}%)`
                  : '';
              setUploadProgressText(`Uploading ${done} / ${total}${pctLabel}...`);
            } else {
              setUploadProgressText('Publishing post...');
            }
          },
        );
      } else {
        setUploadProgressText('Publishing post...');
      }

      const postingAnonymously = isAnonSpace;
      const anonAuthor =
        overrideAnonName || getStoredAnonNickname(user.id, user) || anonNickname || 'Anonymous';

      const created = await createFeedPost({
        userId: user.id,
        authorName: postingAnonymously ? anonAuthor : displayName,
        authorAvatar: avatarUrl ?? '',
        isAnonymous: postingAnonymously,
        authorIsOwner: isOwner,
        authorIsVerified: isVerified,
        caption: cleanCaption,
        media: uploadedMedia,
      });

      if (dismissedComposerUrls.length > 0) {
        saveDismissedPreviewsForPost(created.id, dismissedComposerUrls);
        setDismissedPreviewsMap((prev) => ({
          ...prev,
          [created.id]: dismissedComposerUrls,
        }));
      }

      for (const item of attachments) {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      }
      setAttachments([]);
      setCaption('');
      setDismissedComposerUrls([]);
      onPostCreated(created);
      showToast({
        type: 'success',
        title: postingAnonymously ? 'Anonymous post published' : 'Post published to Feed',
      });

      if (isOwner && !postingAnonymously) {
        void notifyAllUsersOfOwnerPost({
          actorId: user.id,
          actorName: displayName,
          actorAvatar: avatarUrl ?? '',
          postId: created.id,
          caption: cleanCaption || 'Posted new media on ONEWALL Feed.',
          knownMemberIds: Object.keys(membersMap ?? {}),
        });
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'FeedSetupError') {
        onServiceError(error);
      } else {
        const msg = error instanceof Error ? error.message : 'Could not publish your post.';
        setComposerError(msg);
        showToast({ type: 'error', title: 'Publish failed', message: msg });
      }
    } finally {
      setIsPublishing(false);
      setUploadProgressText(null);
    }
  }

  function handleStoryGalleryPicked(files: FileList | null) {
    if (!files || files.length === 0) return;
    const file = files[0];
    const check = validateFeedFile(file);
    if ('error' in check) {
      setStoryError(check.error);
      showToast({ type: 'error', title: 'Unsupported story file', message: check.error });
      return;
    }
    if (check.type !== 'image' && check.type !== 'video') {
      const msg = 'Please pick a photo or video from your gallery for My Story.';
      setStoryError(msg);
      showToast({ type: 'error', title: 'Unsupported story file', message: msg });
      return;
    }
    setStoryError(null);
    setStoryCaption('');
    setStoryTone('obsidian');
    if (stagedStory?.previewUrl) URL.revokeObjectURL(stagedStory.previewUrl);
    setStagedStory({
      file,
      previewUrl: URL.createObjectURL(file),
      mediaType: check.type,
    });
  }

  async function handlePublishStory() {
    if (!stagedStory || isPublishingStory) return;
    setIsPublishingStory(true);
    setStoryUploadPercent(0);
    setStoryError(null);

    try {
      const uploaded = await uploadFeedMediaFiles(user.id, [stagedStory.file], (completed, total, pct) => {
        setStoryUploadPercent(
          typeof pct === 'number' ? pct : Math.round((completed / Math.max(1, total)) * 100),
        );
      });
      const mediaItem = uploaded[0];
      if (!mediaItem?.url) {
        throw new Error('Could not upload story media.');
      }

      const created = await createUserStory({
        userId: user.id,
        authorName: displayName,
        authorAvatar: avatarUrl ?? '',
        authorIsOwner: isOwner,
        authorIsVerified: isVerified,
        mediaUrl: mediaItem.url,
        mediaPath: mediaItem.path,
        caption: storyCaption,
        bgTone: storyTone,
      });

      URL.revokeObjectURL(stagedStory.previewUrl);
      setStagedStory(null);
      setStoryCaption('');
      onStoryCreated?.(created);
    } catch (err) {
      setStoryError(err instanceof Error ? err.message : 'Could not share story.');
    } finally {
      setIsPublishingStory(false);
      setStoryUploadPercent(null);
    }
  }

  async function handleDeleteStory(story: UserStoryRecord) {
    if (deletingStoryId) return;
    setDeletingStoryId(story.id);
    try {
      await deleteUserStory(story, user.id, isOwner);
      onStoryDeleted?.(story.id);
      setViewerState(null);
    } catch {
      // Keep cleanly
    } finally {
      setDeletingStoryId(null);
    }
  }

  async function handleSendStoryReply() {
    if (!activeViewerStory || !storyReplyText.trim() || isSendingStoryReply) return;
    if (activeViewerStory.user_id === user.id || !onSendStoryReply) return;

    setIsSendingStoryReply(true);
    try {
      await onSendStoryReply(activeViewerStory.user_id, storyReplyText.trim(), activeViewerStory);
      setStoryReplyText('');
      setStoryReplyNotice('Reply sent in Messenger');
      window.setTimeout(() => setStoryReplyNotice(null), 2200);
    } catch {
      setStoryReplyNotice('Could not send reply');
      window.setTimeout(() => setStoryReplyNotice(null), 2200);
    } finally {
      setIsSendingStoryReply(false);
    }
  }

  async function handleConfirmDeletePost(post: FeedPostRecord) {
    if (deletingPostId) return;
    setDeletingPostId(post.id);
    try {
      await deleteFeedPost(post);
      setConfirmDeleteId(null);
      onPostDeleted(post.id);
      showToast({ type: 'success', title: 'Post deleted' });
    } catch (error) {
      onServiceError(error);
      showToast({ type: 'error', title: 'Could not delete post' });
    } finally {
      setDeletingPostId(null);
    }
  }

  async function handleCopySql() {
    try {
      await navigator.clipboard.writeText(FEED_SETUP_SQL);
      setCopiedSql(true);
      window.setTimeout(() => setCopiedSql(false), 2000);
    } catch {
      setCopiedSql(false);
    }
  }

  function openShareDialog(post: FeedPostRecord) {
    setSharePost(post);
    setShareQuote('');
    setShareMemberQuery('');
    setSentShareTargets({});
    setShareError(null);
  }

  async function handleShareNowToFeed() {
    if (!sharePost || isSharingToFeed) return;
    if (isFeedWriteLocked) {
      setShareError(
        readOnlyMode?.enabled
          ? readOnlyMode.message || 'Community is currently in read-only mode.'
          : 'Feed posting is temporarily disabled by Admin.',
      );
      return;
    }
    if (!isOwner && shareQuote.trim() && blockedWords.length > 0) {
      const blockedMatch = findBlockedWordMatch(shareQuote, blockedWords);
      if (blockedMatch) {
        setShareError(`Quote blocked by keyword filter ("${blockedMatch}").`);
        return;
      }
    }
    if (isAnonSpace && !hasConfiguredAnonNickname(user.id, user)) {
      setAnonModalState({
        open: true,
        isFirstTime: true,
        onSavedCallback: (savedNick) => {
          void executeShareNowToFeed(savedNick);
        },
      });
      return;
    }

    await executeShareNowToFeed();
  }

  async function executeShareNowToFeed(overrideAnonName?: string) {
    if (!sharePost || isSharingToFeed) return;
    setIsSharingToFeed(true);
    setShareError(null);

    try {
      const encodedCaption = encodeFeedRepostCaption(shareQuote, sharePost);
      const anonAuthor =
        overrideAnonName || getStoredAnonNickname(user.id, user) || anonNickname || 'Anonymous';

      const created = await createFeedPost({
        userId: user.id,
        authorName: isAnonSpace ? anonAuthor : displayName,
        authorAvatar: avatarUrl ?? '',
        isAnonymous: isAnonSpace,
        authorIsOwner: isOwner,
        authorIsVerified: isVerified,
        caption: encodedCaption,
        media: [],
      });

      onPostCreated(created);
      setSharePost(null);
      setShareQuote('');
      showToast({
        type: 'success',
        title: isAnonSpace ? 'Shared to Anonymous Feed' : 'Shared to News Feed',
      });
    } catch (err) {
      setShareError(err instanceof Error ? err.message : 'Could not share post to feed.');
    } finally {
      setIsSharingToFeed(false);
    }
  }

  async function handleSendPostToMember(partnerId: string) {
    if (!sharePost || !onSendPostToDm || sendingShareTargetId) return;
    setSendingShareTargetId(partnerId);
    setShareError(null);
    try {
      await onSendPostToDm(partnerId, sharePost);
      setSentShareTargets((prev) => ({ ...prev, [partnerId]: true }));
    } catch (err) {
      setShareError(err instanceof Error ? err.message : 'Could not send in Messenger.');
    } finally {
      setSendingShareTargetId(null);
    }
  }

  async function handleSendPostToWorld() {
    if (!sharePost || !onSendPostToWorldChat || sendingShareTargetId) return;
    setSendingShareTargetId('__world__');
    setShareError(null);
    try {
      await onSendPostToWorldChat(sharePost);
      setSentShareTargets((prev) => ({ ...prev, __world__: true }));
    } catch (err) {
      setShareError(err instanceof Error ? err.message : 'Could not send to World Chat.');
    } finally {
      setSendingShareTargetId(null);
    }
  }

  async function handleCopySharePost(post: FeedPostRecord) {
    const { quote, repost } = parseFeedRepostCaption(post.caption);
    const liveOrig = repost ? postsById.get(repost.id) : undefined;
    const postAuthorLabel = post.is_anonymous || post.author_name === 'Anonymous'
      ? resolveAnonDisplayLabel(post.author_name, post.user_id === user.id)
      : resolvePublicAuthor(post.user_id, post.author_name, post.author_avatar).name;
    const repostAuthorLabel = repost
      ? repost.isAnonymous
        ? resolveAnonDisplayLabel(
            liveOrig?.author_name || repost.author,
            Boolean(liveOrig && liveOrig.user_id === user.id),
          )
        : resolvePublicAuthor(repost.userId, liveOrig?.author_name || repost.author, repost.avatar).name
      : '';
    const shareText = repost
      ? [
          `${postAuthorLabel} shared ${
            repost.isAnonymous
              ? `${repostAuthorLabel && repostAuthorLabel !== 'Anonymous' ? `${repostAuthorLabel}'s` : 'an anonymous'} post`
              : `${repostAuthorLabel}'s post`
          } on ONEWALL`,
          quote,
          repost.caption,
          repost.media?.[0]?.url,
        ]
          .filter(Boolean)
          .join('\n')
      : [
          `${postAuthorLabel} on ONEWALL`,
          post.caption,
          post.media[0]?.url,
        ]
          .filter(Boolean)
          .join('\n');
    try {
      await navigator.clipboard.writeText(shareText || window.location.href);
      setCopiedPostId(post.id);
      window.setTimeout(() => setCopiedPostId((prev) => (prev === post.id ? null : prev)), 1800);
    } catch {
      // Ignore clipboard restriction
    }
  }

  async function handleReact(
    post: FeedPostRecord,
    reaction: FeedReactionType,
    existing: FeedReactionRecord | null,
  ) {
    if (busyReactionPostId === post.id) return;
    setBusyReactionPostId(post.id);
    setOpenPickerPostId(null);
    setSocialNotice(null);

    try {
      await toggleFeedReaction({
        postId: post.id,
        postAuthorId: post.user_id,
        userId: user.id,
        userName: displayName,
        userAvatar: avatarUrl ?? '',
        reaction,
        existingReaction: existing,
      });
      onReactionChanged();
    } catch (err) {
      if (err instanceof Error && err.name === 'SocialSetupError') {
        onSocialError(err);
        setSocialNotice(
          'Run the ONEWALL Social SQL in Profile or Private Messages once to enable Reactions & Comments.',
        );
      } else {
        setSocialNotice(err instanceof Error ? err.message : 'Could not update reaction.');
      }
    } finally {
      setBusyReactionPostId(null);
    }
  }

  async function handleSubmitComment(post: FeedPostRecord, parentId?: string | null) {
    const body = (parentId ? (replyDraftByPost[parentId] ?? '') : (commentDraftByPost[post.id] ?? '')).trim();
    if (!body || sendingCommentPostId === post.id) return;

    if (!isOwner && (readOnlyMode?.enabled || featureFlags?.feedPosting === false || (requireVerifiedToPost && !isVerified))) {
      showToast({
        type: 'warning',
        title: 'Commenting locked',
        message: readOnlyMode?.enabled
          ? readOnlyMode.message || 'Community is currently in read-only mode.'
          : requireVerifiedToPost && !isVerified
            ? 'Verified account required by Admin to post comments.'
            : 'Feed commenting is temporarily disabled by Admin.',
      });
      return;
    }

    if (!isOwner && body.length > contentPolicies.maxCommentLength) {
      showToast({
        type: 'warning',
        title: 'Comment too long',
        message: `Comments are limited to ${contentPolicies.maxCommentLength} characters.`,
      });
      return;
    }

    if (!isOwner && contentPolicies.blockExternalLinks && containsExternalUrl(body)) {
      showToast({
        type: 'warning',
        title: 'External links blocked',
        message: 'External links in comments are currently blocked by Admin.',
      });
      return;
    }

    if (!isOwner && blockedWords.length > 0) {
      const blockedMatch = findBlockedWordMatch(body, blockedWords);
      if (blockedMatch) {
        showToast({
          type: 'warning',
          title: 'Keyword blocked',
          message: `Comment blocked by keyword filter ("${blockedMatch}").`,
        });
        return;
      }
    }

    const rate = checkRateLimit(`feed-comment:${user.id}`, 10, 60_000);
    if (!rate.allowed) {
      showToast({
        type: 'warning',
        title: 'Commenting too fast',
        message: `Please wait ${rate.waitSeconds}s before commenting again.`,
      });
      return;
    }

    if (!contentPolicies.disableDuplicateSpamGuard && checkDuplicateSpam(user.id, body)) {
      showToast({
        type: 'warning',
        title: 'Spam protection',
        message: 'Repeated identical comments were blocked.',
      });
      return;
    }

    const commentAnon = canPostAnonymously
      ? parentId
        ? (replyAnonByPost[parentId] ?? isAnonSpace)
        : (commentAnonByPost[post.id] !== undefined ? commentAnonByPost[post.id] : isAnonSpace)
      : false;

    if (commentAnon && !hasConfiguredAnonNickname(user.id, user)) {
      setAnonModalState({
        open: true,
        isFirstTime: true,
        onSavedCallback: (savedNick) => {
          void executeSubmitComment(post, parentId, commentAnon, savedNick);
        },
      });
      return;
    }

    await executeSubmitComment(post, parentId, commentAnon);
  }

  async function executeSubmitComment(
    post: FeedPostRecord,
    parentId: string | null | undefined,
    commentAnon: boolean,
    overrideAnonName?: string,
  ) {
    const rawDraft = parentId ? replyDraftByPost[parentId] ?? '' : commentDraftByPost[post.id] ?? '';
    const body = rawDraft.trim();
    if (!body || sendingCommentPostId === post.id) return;

    setSendingCommentPostId(post.id);
    setSocialNotice(null);

    const parentComment = parentId ? comments.find((c) => c.id === parentId) : undefined;
    const anonAuthor =
      overrideAnonName || getStoredAnonNickname(user.id, user) || anonNickname || 'Anonymous';

    try {
      const created = await createFeedComment({
        postId: post.id,
        postAuthorId: post.user_id,
        userId: user.id,
        authorName: commentAnon ? anonAuthor : displayName,
        authorAvatar: avatarUrl ?? '',
        authorIsOwner: isOwner,
        authorIsVerified: isVerified,
        isAnonymous: commentAnon,
        body,
        parentId: parentId || null,
        parentCommentAuthorId: parentComment?.user_id ?? null,
      });
      if (parentId) {
        setReplyDraftByPost((prev) => ({ ...prev, [parentId]: '' }));
        setReplyingToCommentIdByPost((prev) => ({ ...prev, [post.id]: null }));
        setReplyingToLabelByPost((prev) => ({ ...prev, [post.id]: '' }));
        setExpandedReplyThreadsByComment((prev) => ({ ...prev, [parentId]: true }));
        setActiveReplyMentionCommentId(null);
      } else {
        setCommentDraftByPost((prev) => ({ ...prev, [post.id]: '' }));
      }
      setOpenCommentsByPost((prev) => ({ ...prev, [post.id]: true }));
      setActiveCommentMentionPostId(null);
      onCommentCreated(created);
      showToast({ type: 'success', title: parentId ? 'Reply posted' : 'Comment posted' });
    } catch (err) {
      if (err instanceof Error && err.name === 'SocialSetupError') {
        onSocialError(err);
        setSocialNotice(
          'Run the ONEWALL Social SQL in Profile or Private Messages once to enable Reactions & Comments.',
        );
      } else {
        setSocialNotice(err instanceof Error ? err.message : 'Could not post comment.');
      }
    } finally {
      setSendingCommentPostId(null);
    }
  }

  async function handleDeleteComment(comment: FeedCommentRecord) {
    if ((comment.user_id !== user.id && !isOwner) || deletingCommentId) return;
    setDeletingCommentId(comment.id);
    try {
      await deleteFeedComment(comment, user.id, isOwner);
      onCommentDeleted(comment.id);
      showToast({ type: 'info', title: 'Comment deleted' });
    } catch (err) {
      setSocialNotice(err instanceof Error ? err.message : 'Could not delete comment.');
    } finally {
      setDeletingCommentId(null);
    }
  }

  if (setupReason !== null) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: EASE_OUT_EXPO }}
        className="flex-1 overflow-y-auto px-4 sm:px-6 py-8 flex items-center justify-center bg-transparent"
      >
        <div className="max-w-xl w-full glass-surface rounded-2xl p-5 sm:p-8 space-y-5">
          <div>
            <h2 className="font-serif text-xl sm:text-2xl font-semibold text-zinc-900 dark:text-white mb-1.5">
              {setupReason === 'missing_bucket'
                ? 'Create the ONEWALL media storage bucket'
                : setupReason === 'permission_denied'
                  ? 'Grant Feed permissions in Supabase'
                  : 'Enable the ONEWALL Feed in Supabase'}
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-200 leading-relaxed">
              Run this SQL once in your Supabase SQL Editor to create the{' '}
              <code className="font-mono text-xs bg-zinc-100 dark:bg-zinc-800 dark:text-white px-1.5 py-0.5 rounded">
                public.feed_posts
              </code>{' '}
              table and{' '}
              <code className="font-mono text-xs bg-zinc-100 dark:bg-zinc-800 dark:text-white px-1.5 py-0.5 rounded">
                feed-media
              </code>{' '}
              storage bucket:
            </p>
          </div>

          <div className="relative">
            <pre className="p-4 bg-zinc-900 text-zinc-100 text-xs font-mono rounded-xl overflow-x-auto leading-relaxed max-h-64 sm:max-h-72">
              {FEED_SETUP_SQL}
            </pre>
            <button
              type="button"
              onClick={handleCopySql}
              className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white bg-[#1877F2] hover:bg-[#166FE5] rounded-lg transition-colors cursor-pointer"
            >
              {copiedSql ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy SQL</span>
                </>
              )}
            </button>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onRetrySetup}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#166FE5] rounded-lg transition-all cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>I ran the SQL — Retry</span>
            </button>
          </div>
        </div>
      </motion.div>
    );
  }

  const canSubmit = (caption.trim().length > 0 || attachments.length > 0) && !isPublishing;
  const mediaAttachments = attachments.filter((a) => a.type !== 'document');
  const docAttachments = attachments.filter((a) => a.type === 'document');
  const firstName = displayName.trim().split(/\s+/)[0] || displayName;

  const feedFilterTabs = [
    {
      id: 'all',
      label: isAnonSpace ? 'Anonymous Feed' : 'News Feed',
      shortLabel: 'All',
      count: activeSpacePosts.length,
    },
    { id: 'photos', label: 'Photos', shortLabel: 'Photos', count: null },
    { id: 'videos', label: 'Watch Videos', shortLabel: 'Videos', count: null },
    { id: 'files', label: 'Shared Files', shortLabel: 'Files', count: filesPostsCount },
    {
      id: 'mine',
      label: isAnonSpace ? 'My Anon Posts' : 'My Timeline',
      shortLabel: 'Mine',
      count: myPostsCount,
    },
  ] as const;

  const cardSurface = isAnonSpace
    ? 'bg-[#161221]/82 backdrop-blur-xl border border-[#2C233F]/90 text-zinc-100 shadow-[0_10px_30px_-10px_rgba(0,0,0,0.48)]'
    : 'glass-surface text-[#1C1014] dark:text-zinc-100';

  return (
    <div
      ref={feedScrollRef}
      className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-2.5 sm:px-5 lg:px-6 py-4 transition-colors duration-500 relative ${
        isAnonSpace
          ? 'bg-[radial-gradient(ellipse_at_top,#1D142B_0%,#0B0912_65%)]'
          : 'bg-transparent'
      }`}
    >
      {/* Hidden Phone Gallery Input for Facebook "My Story" (No capture attribute so mobile opens Photo/Video Gallery picker) */}
      <input
        ref={storyFileInputRef}
        type="file"
        accept="image/*,video/*"
        className="hidden"
        onChange={(e) => {
          handleStoryGalleryPicked(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Smooth Cinematic Mode Transition Overlay */}
      <AnimatePresence>
        {spaceTransitionTo && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24 }}
            className={`fixed inset-0 z-50 pointer-events-none flex items-center justify-center backdrop-blur-md ${
              spaceTransitionTo === 'anonymous' ? 'bg-[#09070F]/80' : 'bg-white/55 dark:bg-[#0D0A0C]/75'
            }`}
          >
            <motion.div
              initial={{ scale: 0.88, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 1.06, opacity: 0 }}
              transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
              className={`px-6 py-5 rounded-3xl shadow-2xl flex flex-col items-center gap-2.5 border ${
                spaceTransitionTo === 'anonymous'
                  ? 'bg-[#161221]/90 backdrop-blur-2xl border-[#F6DF8D]/30 text-white'
                  : 'glass-modal text-[#1C1014] dark:text-white'
              }`}
            >
              <div
                className={`w-14 h-14 rounded-2xl flex items-center justify-center ${
                  spaceTransitionTo === 'anonymous'
                    ? 'bg-[#2D141B] text-[#F6DF8D] border border-[#F6DF8D]/25'
                    : 'bg-[#881337]/12 dark:bg-rose-500/15 text-[#881337] dark:text-rose-300 border border-[#881337]/20 dark:border-rose-400/25'
                }`}
              >
                {spaceTransitionTo === 'anonymous' ? (
                  <EyeOff className="w-7 h-7" aria-hidden="true" />
                ) : (
                  <Globe className="w-7 h-7" aria-hidden="true" />
                )}
              </div>
              <p className="text-base font-bold">
                {spaceTransitionTo === 'anonymous'
                  ? 'Entering Anonymous Mode'
                  : 'Returning to Public Feed'}
              </p>
              <p
                className={`text-xs leading-relaxed ${
                  spaceTransitionTo === 'anonymous' ? 'text-zinc-200' : 'text-[#5C434B] dark:text-zinc-300'
                }`}
              >
                {spaceTransitionTo === 'anonymous'
                  ? 'Switching dashboard to anonymous-only posts...'
                  : 'Loading public timelines and stories...'}
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <div
        key={feedSpace}
        className="w-full max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5 items-start pb-10"
      >
          {/* Left Navigation Rail */}
          <aside className="hidden lg:flex lg:col-span-3 flex-col gap-3 lg:sticky lg:top-4 lg:self-start lg:max-h-[calc(100dvh-5.5rem)] lg:overflow-y-auto lg:overscroll-contain scrollbar-none">
            {/* Dedicated Dashboard Mode Switcher */}
            <div className={`rounded-2xl p-2 ${cardSurface}`}>
              <div
                className={`grid grid-cols-2 gap-1 p-1 rounded-xl ${
                  isAnonSpace ? 'bg-[#0E0B16]/85 border border-[#2C233F]' : 'glass-subtle'
                }`}
              >
                <button
                  type="button"
                  onClick={() => switchFeedSpace('public')}
                  className={`py-2 px-2.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    !isAnonSpace
                      ? 'bg-[#881337] text-white shadow-xs'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Public Feed</span>
                </button>
                <button
                  type="button"
                  onClick={() => switchFeedSpace('anonymous')}
                  className={`py-2 px-2.5 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    isAnonSpace
                      ? 'bg-[#2D141B] text-[#F6DF8D] shadow-xs ring-1 ring-[#F6DF8D]/30'
                      : 'text-[#5C434B] dark:text-zinc-300 hover:text-[#1C1014] dark:hover:text-white'
                  }`}
                >
                  <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Anonymous</span>
                  {anonPosts.length > 0 && (
                    <span className="text-[10px] font-mono opacity-85 tabular-nums">
                      ({anonPosts.length})
                    </span>
                  )}
                </button>
              </div>
            </div>

            <div className={`rounded-2xl p-2.5 space-y-1 ${cardSurface}`}>
              {isAnonSpace ? (
                <div className="flex items-center gap-3 p-2">
                  <AnonymousPixelAvatar
                    seedId={user.id}
                    alt={anonNickname || 'Anonymous'}
                    className="w-10 h-10 rounded-full border border-[#F6DF8D]/35 bg-[#1A102B]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <p className="text-[15px] font-bold text-[#F6DF8D] truncate">
                        {anonNickname || 'Anonymous Mode'}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          setAnonModalState({ open: true, isFirstTime: !hasAnonNickname })
                        }
                        title="Edit anonymous nickname"
                        aria-label="Edit anonymous nickname"
                        className="p-1 rounded-lg hover:bg-white/10 text-[#F6DF8D]/80 hover:text-[#F6DF8D] cursor-pointer shrink-0"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <p className="text-xs text-zinc-300">Pixel persona · Identity hidden</p>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onOpenProfile(user.id)}
                  className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors text-left cursor-pointer"
                >
                  {storyGroupIndexByUserId.has(user.id) ? (
                    <span className="p-[2px] rounded-full ig-story-ring shrink-0">
                      <span className="block p-[1.5px] rounded-full ig-story-ring-inner">
                        <AvatarBadge avatarUrl={avatarUrl} name={displayName} size="md" />
                      </span>
                    </span>
                  ) : (
                    <AvatarBadge avatarUrl={avatarUrl} name={displayName} size="md" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="text-[15px] font-semibold text-[#1C1014] dark:text-white truncate">
                        {displayName}
                      </span>
                      <UserBadges
                        isOwner={isOwner}
                        isDeveloper={isDeveloper}
                        isVerified={isVerified}
                        compact
                      />
                    </div>
                    <p className="text-xs text-[#5C434B] dark:text-zinc-400">View your timeline</p>
                  </div>
                </button>
              )}

              <div className="px-1 py-1.5 space-y-2">
                <div className="relative">
                  <Search
                    className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${
                      isAnonSpace ? 'text-zinc-300' : 'text-[#5C434B] dark:text-zinc-400'
                    }`}
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => onSearchChange(e.target.value)}
                    placeholder={
                      isAnonSpace
                        ? 'Search posts & #hashtags...'
                        : 'Search posts, #hashtags, @users...'
                    }
                    aria-label="Search feed posts, hashtags, and files"
                    className={`w-full pl-9 pr-3 py-2 min-h-[38px] text-sm rounded-xl focus:outline-none transition-colors ${
                      isAnonSpace
                        ? 'bg-[#0E0B16]/80 border border-[#2C233F] focus:border-[#F6DF8D]/50 text-white placeholder:text-zinc-300'
                        : 'glass-input focus:border-[#881337]/50 dark:focus:border-rose-400/50 text-[#1C1014] dark:text-white placeholder:text-[#6B5058] dark:placeholder:text-zinc-400'
                    }`}
                  />
                </div>

                {/* Latest vs Trending Sort Switch */}
                <div
                  className={`grid grid-cols-2 gap-1 p-1 rounded-xl ${
                    isAnonSpace ? 'bg-[#0E0B16]/85 border border-[#2C233F]' : 'glass-subtle'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSortMode('latest')}
                    className={`py-1.5 px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      sortMode === 'latest'
                        ? isAnonSpace
                          ? 'bg-[#2D141B] text-[#F6DF8D]'
                          : 'bg-white/90 dark:bg-zinc-800/90 text-[#881337] dark:text-rose-300 shadow-xs'
                        : isAnonSpace
                          ? 'text-zinc-300 hover:text-white'
                          : 'text-[#5C434B] dark:text-zinc-300 hover:text-[#1C1014] dark:hover:text-white'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Latest</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSortMode('trending')}
                    className={`py-1.5 px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      sortMode === 'trending'
                        ? isAnonSpace
                          ? 'bg-[#2D141B] text-[#F6DF8D]'
                          : 'bg-white/90 dark:bg-zinc-800/90 text-[#881337] dark:text-rose-300 shadow-xs'
                        : isAnonSpace
                          ? 'text-zinc-300 hover:text-white'
                          : 'text-[#5C434B] dark:text-zinc-300 hover:text-[#1C1014] dark:hover:text-white'
                    }`}
                  >
                    <Flame className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Trending</span>
                  </button>
                </div>
              </div>

              <div
                className={`pt-2 border-t space-y-0.5 ${
                  isAnonSpace ? 'border-[#2C233F]' : 'border-black/[0.08] dark:border-white/[0.10]'
                }`}
                role="tablist"
                aria-label="Filter feed posts"
              >
                {feedFilterTabs.map((tab) => {
                  const active = filterMode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => onFilterChange(tab.id)}
                      className={`w-full px-2.5 py-2 min-h-[40px] rounded-xl flex items-center justify-between gap-2 text-[14px] font-semibold transition-colors cursor-pointer ${
                        isAnonSpace
                          ? active
                            ? 'bg-[#2D141B] text-[#F6DF8D]'
                            : 'text-zinc-200 hover:bg-[#1E182D]'
                          : active
                            ? 'bg-[#881337]/10 dark:bg-rose-500/15 text-[#881337] dark:text-rose-300 border border-[#881337]/15 dark:border-rose-400/20'
                            : 'text-[#1C1014] dark:text-zinc-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                      }`}
                    >
                      <span>{tab.label}</span>
                      {tab.count !== null && (
                        <span
                          className={`text-xs font-mono tabular-nums ${
                            isAnonSpace
                              ? active
                                ? 'text-[#F6DF8D]'
                                : 'text-zinc-300'
                              : active
                                ? 'text-[#881337] dark:text-rose-300'
                                : 'text-[#5C434B] dark:text-zinc-400'
                          }`}
                        >
                          {tab.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {onOpenSection && !isAnonSpace && (
              <div className="glass-surface rounded-2xl p-2.5 space-y-0.5">
                <p className="px-2.5 py-1.5 text-xs font-semibold text-[#5C434B] dark:text-zinc-400">
                  Shortcuts
                </p>
                <button
                  type="button"
                  onClick={() => onOpenSection('confessions')}
                  className="w-full px-2.5 py-2 min-h-[42px] rounded-xl flex items-center gap-2.5 text-[14px] font-semibold text-[#1C1014] dark:text-zinc-100 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  <span className="w-8 h-8 rounded-xl bg-[#881337]/10 dark:bg-rose-500/15 border border-[#881337]/20 dark:border-rose-400/25 text-[#881337] dark:text-rose-300 backdrop-blur-md flex items-center justify-center shrink-0">
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <span>Confessions</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenSection('polls')}
                  className="w-full px-2.5 py-2 min-h-[42px] rounded-xl flex items-center gap-2.5 text-[14px] font-semibold text-[#1C1014] dark:text-zinc-100 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  <span className="w-8 h-8 rounded-xl bg-amber-500/12 dark:bg-amber-400/15 border border-amber-500/25 dark:border-amber-400/25 text-amber-700 dark:text-amber-300 backdrop-blur-md flex items-center justify-center shrink-0">
                    <BarChart3 className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <span>Polls &amp; Votes</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenSection('marketplace')}
                  className="w-full px-2.5 py-2 min-h-[42px] rounded-xl flex items-center gap-2.5 text-[14px] font-semibold text-[#1C1014] dark:text-zinc-100 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  <span className="w-8 h-8 rounded-xl bg-emerald-500/12 dark:bg-emerald-400/15 border border-emerald-500/25 dark:border-emerald-400/25 text-emerald-700 dark:text-emerald-300 backdrop-blur-md flex items-center justify-center shrink-0">
                    <Store className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <span>Marketplace</span>
                </button>
                <a
                  href={DISCORD_SERVER_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full px-2.5 py-2 min-h-[42px] rounded-xl flex items-center justify-between gap-2 text-[14px] font-semibold text-[#4F5BD5] dark:text-indigo-300 hover:bg-[#5865F2]/10 transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <span className="w-8 h-8 rounded-xl bg-[#5865F2]/12 dark:bg-indigo-400/15 border border-[#5865F2]/25 dark:border-indigo-400/25 text-[#5865F2] dark:text-indigo-300 backdrop-blur-md flex items-center justify-center shrink-0">
                      <DiscordIcon className="w-4 h-4" />
                    </span>
                    <span>Discord Server</span>
                  </span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-80" aria-hidden="true" />
                </a>
              </div>
            )}

            <div className="flex items-center gap-2">
              {!isVerified && !isOwner && !isAnonSpace && (
                <button
                  type="button"
                  onClick={onOpenVerifyModal}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 min-h-[40px] text-xs font-semibold text-sky-700 dark:text-sky-300 glass-surface hover:bg-white/95 dark:hover:bg-zinc-800/80 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                >
                  <BadgeCheck className="w-4 h-4 fill-sky-500 text-white" aria-hidden="true" />
                  <span>Get Verified</span>
                </button>
              )}
              <button
                type="button"
                onClick={onRefresh}
                disabled={isRefreshing}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 min-h-[40px] text-xs font-semibold rounded-xl transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60 ${
                  isAnonSpace
                    ? 'bg-[#161221]/85 backdrop-blur-xl border border-[#2C233F] text-zinc-100 hover:bg-[#1E182D]'
                    : 'text-[#1C1014] dark:text-white glass-surface hover:bg-white/95 dark:hover:bg-zinc-800/80'
                }`}
              >
                <RefreshCw
                  className={`w-4 h-4 ${isAnonSpace ? 'text-[#F6DF8D]' : 'text-[#881337] dark:text-rose-300'} ${
                    isRefreshing ? 'animate-spin' : ''
                  }`}
                  aria-hidden="true"
                />
                <span>Refresh</span>
              </button>
            </div>

            <AdSenseUnit
              adClient="ca-pub-3254626386978617"
              adSlot="9739135393"
              isDarkSurface={isAnonSpace}
            />
          </aside>

          {/* Center Feed Column */}
          <div className="lg:col-span-6 space-y-4 min-w-0">
            {/* Mobile Space Switcher + Search + Sort + Filter Strip */}
            <div className={`lg:hidden rounded-2xl p-3 space-y-2.5 ${cardSurface}`}>
              <div
                className={`grid grid-cols-2 gap-1 p-1 rounded-xl ${
                  isAnonSpace ? 'bg-[#0E0B16]/85 border border-[#2C233F]' : 'glass-subtle'
                }`}
              >
                <button
                  type="button"
                  onClick={() => switchFeedSpace('public')}
                  className={`py-2 px-3 min-h-[38px] rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    !isAnonSpace
                      ? 'bg-[#881337] text-white shadow-xs'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Public Feed</span>
                </button>
                <button
                  type="button"
                  onClick={() => switchFeedSpace('anonymous')}
                  className={`py-2 px-3 min-h-[38px] rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    isAnonSpace
                      ? 'bg-[#2D141B] text-[#F6DF8D] shadow-xs ring-1 ring-[#F6DF8D]/30'
                      : 'text-[#5C434B] dark:text-zinc-300 hover:text-[#1C1014] dark:hover:text-white'
                  }`}
                >
                  <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Anonymous Mode</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search
                    className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none ${
                      isAnonSpace ? 'text-zinc-300' : 'text-[#5C434B] dark:text-zinc-400'
                    }`}
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => onSearchChange(e.target.value)}
                    placeholder={
                      isAnonSpace
                        ? 'Search posts & #hashtags...'
                        : 'Search posts, #hashtags, @users...'
                    }
                    aria-label="Search feed posts, hashtags, and files"
                    className={`w-full pl-9 pr-3 py-2 min-h-[40px] text-sm rounded-xl focus:outline-none transition-colors ${
                      isAnonSpace
                        ? 'bg-[#0E0B16]/80 border border-[#2C233F] text-white placeholder:text-zinc-300'
                        : 'glass-input focus:border-[#881337]/50 dark:focus:border-rose-400/50 text-[#1C1014] dark:text-white placeholder:text-[#6B5058] dark:placeholder:text-zinc-400'
                    }`}
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setSortMode((prev) => (prev === 'latest' ? 'trending' : 'latest'))
                  }
                  aria-label={`Sorted by ${sortMode}`}
                  title={sortMode === 'trending' ? 'Showing Trending' : 'Showing Latest'}
                  className={`min-h-[40px] px-3 inline-flex items-center gap-1 rounded-xl text-xs font-semibold cursor-pointer shrink-0 ${
                    sortMode === 'trending'
                      ? 'bg-[#881337]/12 text-[#881337] dark:bg-rose-500/20 dark:text-rose-200 backdrop-blur-md border border-[#881337]/20 dark:border-rose-400/25'
                      : isAnonSpace
                        ? 'bg-[#0E0B16]/85 text-zinc-100 border border-[#2C233F]'
                        : 'glass-subtle text-[#1C1014] dark:text-white'
                  }`}
                >
                  {sortMode === 'trending' ? (
                    <Flame className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{sortMode === 'trending' ? 'Trending' : 'Latest'}</span>
                </button>
                <button
                  type="button"
                  onClick={onRefresh}
                  disabled={isRefreshing}
                  aria-label="Refresh feed"
                  className={`min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl cursor-pointer disabled:opacity-60 shrink-0 ${
                    isAnonSpace
                      ? 'bg-[#0E0B16]/85 border border-[#2C233F] text-[#F6DF8D] hover:bg-[#1E182D]'
                      : 'glass-subtle hover:bg-white/80 dark:hover:bg-white/[0.1] text-[#881337] dark:text-rose-300'
                  }`}
                >
                  <RefreshCw
                    className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              </div>

              <div
                className={`flex items-center gap-1 overflow-x-auto scrollbar-none p-1 rounded-xl ${
                  isAnonSpace ? 'bg-[#0E0B16]/85 border border-[#2C233F]' : 'glass-subtle'
                }`}
                role="tablist"
                aria-label="Filter feed posts"
              >
                {feedFilterTabs.map((tab) => {
                  const active = filterMode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => onFilterChange(tab.id)}
                      className={`flex-1 min-w-[60px] px-3 py-1.5 min-h-[38px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isAnonSpace
                          ? active
                            ? 'bg-[#2D141B] text-[#F6DF8D]'
                            : 'text-zinc-200 hover:text-white'
                          : active
                            ? 'bg-white/90 dark:bg-zinc-800/90 text-[#881337] dark:text-rose-300 shadow-xs'
                            : 'text-[#5C434B] dark:text-zinc-300 hover:text-[#1C1014] dark:hover:text-white'
                      }`}
                    >
                      {tab.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            <AnimatePresence>
              {isRefreshing && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="flex items-center justify-center gap-2 py-1.5 text-xs font-semibold text-[#881337] dark:text-rose-300"
                >
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  <span>Refreshing ONEWALL feed...</span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Anonymous Mode Banner when inside Anonymous Dashboard */}
            {isAnonSpace ? (
              <div className="rounded-xl bg-gradient-to-r from-[#2D141B] via-[#1C1229] to-[#161221] border border-[#F6DF8D]/25 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 text-white shadow-md">
                <div className="flex items-center gap-3 min-w-0">
                  <AnonymousPixelAvatar
                    seedId={user.id}
                    alt={anonNickname || 'Anonymous'}
                    className="w-10 h-10 rounded-full border border-[#F6DF8D]/40 bg-[#1A102B]"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#F6DF8D] truncate">
                      Anonymous Dashboard · {anonNickname || 'Incognito Feed'}
                    </p>
                    <p className="text-xs text-zinc-300">
                      Only anonymous posts appear here. Every member gets a unique pixel avatar.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setAnonModalState({ open: true, isFirstTime: !hasAnonNickname })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-semibold text-[#F6DF8D] bg-[#2D141B] hover:bg-[#3E1B25] border border-[#F6DF8D]/25 rounded-lg transition-colors cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Nickname</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => switchFeedSpace('public')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-bold text-[#050505] bg-white hover:bg-zinc-100 rounded-lg transition-colors cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Public Feed</span>
                  </button>
                </div>
              </div>
            ) : !isOwner && featureFlags?.stories === false ? null : (
              /* Instagram × Facebook Stories Strip ("Your Story" + Circular Gradient Rings + Story Archive) */
              <div className="glass-surface rounded-2xl px-3.5 py-3 space-y-2.5">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-xs font-bold tracking-wide text-[#5C434B] dark:text-zinc-300">
                    Stories
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsStoryArchiveOpen(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold text-[#881337] dark:text-rose-300 hover:bg-[#881337]/8 dark:hover:bg-rose-500/15 transition-colors cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Archive</span>
                  </button>
                </div>

                <div className="flex items-start gap-3.5 overflow-x-auto pb-0.5 scrollbar-none">
                  {/* Add Story Circle -> Opens Phone Photo Gallery */}
                  <button
                    type="button"
                    onClick={() => storyFileInputRef.current?.click()}
                    className="flex flex-col items-center gap-1.5 shrink-0 w-[72px] group cursor-pointer focus:outline-none"
                  >
                    <div className="relative w-[66px] h-[66px] rounded-full p-[2px] border border-dashed border-[#881337]/35 dark:border-rose-400/40 group-hover:border-[#881337] dark:group-hover:border-rose-300 transition-colors">
                      <div className="w-full h-full rounded-full overflow-hidden">
                        <UserAvatar
                          src={avatarUrl}
                          name={displayName}
                          user={user}
                          className="w-full h-full group-hover:scale-105 transition-transform duration-300"
                          fallbackClassName="bg-gradient-to-br from-[#4C0519] to-[#881337] text-white font-bold"
                          initialsClassName="text-lg"
                        />
                      </div>
                      <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-gradient-to-br from-[#881337] to-[#E11D48] text-white border-[2.5px] border-white dark:border-[#0f121c] flex items-center justify-center shadow-sm">
                        <Plus className="w-3.5 h-3.5" strokeWidth={2.7} aria-hidden="true" />
                      </span>
                    </div>
                    <span className="block w-full text-center text-[11px] font-semibold text-[#1C1014] dark:text-zinc-200 truncate">
                      Add Story
                    </span>
                  </button>

                  {storyGroups.map((group, gIndex) => {
                    const latest = group.stories[group.stories.length - 1];
                    const latestIsVideo = isVideoStory(latest);
                    const isOwnGroup = group.user_id === user.id;
                    const ownTotalViews = isOwnGroup
                      ? group.stories.reduce(
                          (acc, st) => acc + (storyViewsByStoryId[st.id]?.length ?? 0),
                          0,
                        )
                      : 0;
                    return (
                      <button
                        key={group.user_id}
                        type="button"
                        onClick={() => {
                          setIsStoryPaused(false);
                          setShowStoryViewersSheet(false);
                          setStoryProgress(0);
                          setStoryReplyText('');
                          setViewerState({ groupIndex: gIndex, storyIndex: 0 });
                        }}
                        className="flex flex-col items-center gap-1.5 shrink-0 w-[72px] group cursor-pointer focus:outline-none"
                      >
                        <div className="relative w-[68px] h-[68px] rounded-full p-[2.5px] ig-story-ring group-hover:scale-[1.03] transition-transform duration-200 shadow-xs">
                          <div className="w-full h-full rounded-full p-[2.5px] ig-story-ring-inner">
                            <div className="w-full h-full rounded-full overflow-hidden">
                              <UserAvatar
                                src={group.author_avatar || null}
                                name={group.author_name}
                                className="w-full h-full"
                                fallbackClassName="bg-gradient-to-br from-[#580B1F] to-[#9F1239] text-white font-bold"
                                initialsClassName="text-base"
                              />
                            </div>
                          </div>

                          {latestIsVideo && (
                            <span
                              className="absolute bottom-0 right-0 w-5 h-5 rounded-full glass-icon-overlay flex items-center justify-center shadow-sm"
                              aria-label="Video story"
                            >
                              <Play className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
                            </span>
                          )}

                          {group.stories.length > 1 && (
                            <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#881337] text-white border-2 border-white dark:border-[#0f121c] text-[10px] font-bold flex items-center justify-center tabular-nums shadow-xs">
                              {group.stories.length}
                            </span>
                          )}
                        </div>

                        <div className="w-full text-center space-y-0.5">
                          <span className="block text-[11px] font-medium text-[#1C1014] dark:text-zinc-200 truncate leading-tight">
                            {isOwnGroup ? 'Your Story' : group.author_name}
                          </span>
                          {isOwnGroup && ownTotalViews > 0 && (
                            <span className="inline-flex items-center justify-center gap-0.5 text-[10px] text-[#6B5058] dark:text-zinc-400 tabular-nums leading-none">
                              <Eye className="w-2.5 h-2.5" aria-hidden="true" />
                              <span>{ownTotalViews}</span>
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <AnimatePresence>
              {(errorBanner || socialNotice) && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  role="alert"
                  className="flex items-start gap-2.5 px-4 py-3 bg-red-500/10 dark:bg-red-500/15 backdrop-blur-md border border-red-500/25 rounded-2xl text-sm text-red-700 dark:text-red-200"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{socialNotice || errorBanner}</span>
                </motion.div>
              )}
            </AnimatePresence>

            {!isAnonSpace && !memoryDismissed && onThisDayMemory && (
              <div className="rounded-2xl glass-surface p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#881337] dark:text-rose-300">
                    <History className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>On This Day · {onThisDayMemory.label}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMemoryDismissed(true)}
                    aria-label="Dismiss memory"
                    className="p-1 text-[#5C434B] dark:text-zinc-400 hover:text-[#1C1014] dark:hover:text-white rounded-lg cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
                <p className="text-[15px] text-[#1C1014] dark:text-zinc-200 line-clamp-2 leading-relaxed">
                  {onThisDayMemory.post.caption || 'Shared a photo or attachment on ONEWALL.'}
                </p>
                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      const postEl = postRefs.current[onThisDayMemory.post.id];
                      if (postEl) {
                        postEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      }
                    }}
                    className="min-h-[34px] px-3 rounded-lg glass-subtle hover:bg-white/80 dark:hover:bg-white/[0.1] text-xs font-semibold text-[#4C0519] dark:text-rose-200 cursor-pointer"
                  >
                    View Memory
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCaption((prev) =>
                        prev.trim()
                          ? prev
                          : `On This Day (${onThisDayMemory.label}): "${(onThisDayMemory.post.caption || '').slice(0, 180)}"`,
                      );
                      composerInputRef.current?.focus();
                    }}
                    className="min-h-[34px] px-3 rounded-lg bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold cursor-pointer"
                  >
                    Reflect in Composer
                  </button>
                </div>
              </div>
            )}

            {/* Composer Card */}
            <motion.form
              ref={composerFormRef}
              onSubmit={handlePublishPost}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
              onDragEnter={handleDragEnter}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={`relative rounded-2xl p-3.5 sm:p-4 transition-all ${cardSurface} ${
                isDragging
                  ? isAnonSpace
                    ? 'ring-2 ring-[#F6DF8D]'
                    : 'ring-2 ring-[#881337] bg-[#881337]/5 dark:bg-rose-950/30'
                  : composerHighlight
                    ? isAnonSpace
                      ? 'ring-2 ring-[#F6DF8D] shadow-lg'
                      : 'ring-2 ring-[#881337] dark:ring-emerald-400 shadow-lg'
                    : ''
              }`}
            >
              <div className="flex items-start gap-2.5">
                {isAnonSpace ? (
                  <AnonymousPixelAvatar
                    seedId={user.id}
                    alt={anonNickname || 'Anonymous'}
                    className="w-10 h-10 rounded-full border border-[#F6DF8D]/35 bg-[#1A102B]"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenProfile(user.id)}
                    className="shrink-0 cursor-pointer"
                  >
                    <AvatarBadge avatarUrl={avatarUrl} name={displayName} size="md" />
                  </button>
                )}

                <div className="flex-1 min-w-0">
                  <textarea
                    ref={composerInputRef}
                    value={caption}
                    onChange={(e) => {
                      setCaption(e.target.value);
                      setComposerCursor(e.target.selectionStart);
                    }}
                    onClick={(e) => setComposerCursor(e.currentTarget.selectionStart)}
                    onKeyUp={(e) => setComposerCursor(e.currentTarget.selectionStart)}
                    onPaste={handlePasteFiles}
                    rows={caption.includes('\n') || attachments.length > 0 ? 3 : 2}
                    placeholder={
                      isAnonSpace
                        ? `Post as ${anonNickname || 'Anonymous'}... Tag @username, #topic, or paste a link`
                        : "What's on your mind?"
                    }
                    aria-label="Write a feed post"
                    disabled={isPublishing}
                    className={`w-full resize-none rounded-xl px-4 py-2.5 text-[15px] sm:text-[16px] leading-[1.45] focus:outline-none transition-colors ${
                      isAnonSpace
                        ? 'bg-[#0E0B16]/80 border border-[#2C233F] focus:border-[#F6DF8D]/50 text-white placeholder:text-zinc-300'
                        : 'glass-input text-[#1C1014] dark:text-white placeholder:text-[#6B5058] dark:placeholder:text-zinc-400 focus:border-[#881337]/50 dark:focus:border-rose-400/50'
                    }`}
                  />
                  {composerMention && (
                    <MentionSuggestionsPopover
                      query={composerMention.query}
                      membersMap={membersMap}
                      excludeUserId={user.id}
                      darkSurface={isAnonSpace}
                      onSelect={(_, handle) => {
                        const res = insertMentionToken(caption, composerMention, handle);
                        setCaption(res.nextText);
                        setComposerCursor(res.nextCursor);
                        window.requestAnimationFrame(() => {
                          if (composerInputRef.current) {
                            composerInputRef.current.focus();
                            composerInputRef.current.setSelectionRange(
                              res.nextCursor,
                              res.nextCursor,
                            );
                          }
                        });
                      }}
                    />
                  )}
                </div>
              </div>

              {/* Automatic Rich Link Previews in Composer (with Dismiss X) */}
              {showLinkPreviews && visibleComposerUrls.length > 0 && (
                <div className="mt-3 space-y-2">
                  {visibleComposerUrls.map((url) => (
                    <LinkPreviewCard
                      key={url}
                      url={url}
                      compact
                      darkSurface={isAnonSpace}
                      membersMap={membersMap}
                      onOpenProfile={onOpenProfile}
                      onDismiss={(targetUrl) =>
                        setDismissedComposerUrls((prev) =>
                          prev.includes(targetUrl) ? prev : [...prev, targetUrl],
                        )
                      }
                    />
                  ))}
                </div>
              )}

              {/* Saved Drafts Drawer inside Composer */}
              <AnimatePresence>
                {showDraftsDrawer && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className={`mt-3 rounded-xl border p-3 space-y-2 overflow-hidden ${
                      isAnonSpace
                        ? 'border-[#2C233F] bg-[#0E0B16]'
                        : 'border-[#E4E6EB] dark:border-zinc-800 bg-[#F7F8FA] dark:bg-zinc-950'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold dark:text-white">Saved Drafts ({drafts.length})</span>
                      <button
                        type="button"
                        onClick={() => setShowDraftsDrawer(false)}
                        className="text-xs text-[#65676B] hover:text-[#050505] dark:text-zinc-200 dark:hover:text-white cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                    {drafts.length === 0 ? (
                      <p className="text-xs text-[#65676B] dark:text-zinc-200 py-2">
                        No saved drafts yet. Write a post and click “Save Draft” to keep it for later.
                      </p>
                    ) : (
                      <div className="space-y-1.5 max-h-48 overflow-y-auto">
                        {drafts.map((d) => (
                          <div
                            key={d.id}
                            className={`flex items-center justify-between gap-2 p-2.5 rounded-lg border ${
                              isAnonSpace
                                ? 'border-[#2C233F] bg-[#161221]'
                                : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-medium truncate dark:text-white">{d.caption}</p>
                              <p className="text-[11px] text-[#65676B] dark:text-zinc-200">
                                {d.isAnon ? 'Anonymous Draft · ' : ''}
                                {formatRelativeOrClock(d.updatedAt)}
                              </p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleRestoreDraft(d)}
                                className="px-2.5 py-1 rounded-md bg-[#1877F2] text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Resume
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteDraft(d.id)}
                                aria-label="Delete draft"
                                className="p-1.5 rounded-md text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>

              {isDragging && (
                <div className="mt-3 rounded-xl border-2 border-dashed border-[#1877F2] bg-[#E7F3FF] dark:bg-sky-950/60 px-4 py-4 flex items-center justify-center gap-2 text-sm font-semibold text-[#1877F2] dark:text-sky-300">
                  <UploadCloud className="w-5 h-5" aria-hidden="true" />
                  <span>Drop up to {MAX_FEED_MEDIA_COUNT} pictures, videos, or files</span>
                </div>
              )}

              {/* Staged Photos/Videos Preview */}
              <AnimatePresence>
                {mediaAttachments.length > 0 && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    className={`mt-3 rounded-xl border p-2.5 space-y-2.5 ${
                      isAnonSpace
                        ? 'border-[#2C233F] bg-[#0E0B16]'
                        : 'border-[#E4E6EB] dark:border-zinc-800 bg-[#F7F8FA] dark:bg-zinc-950'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                      <span className="text-xs font-semibold tabular-nums">
                        {attachments.length} / {MAX_FEED_MEDIA_COUNT} attached
                      </span>
                      <div className="flex items-center gap-2">
                        {attachments.length < MAX_FEED_MEDIA_COUNT && (
                          <button
                            type="button"
                            disabled={isPublishing}
                            onClick={() => imageInputRef.current?.click()}
                            className={`text-xs font-semibold hover:underline cursor-pointer disabled:opacity-50 ${
                              isAnonSpace ? 'text-[#F6DF8D]' : 'text-[#1877F2]'
                            }`}
                          >
                            + Add photos
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isPublishing}
                          onClick={handleClearAllAttachments}
                          className="text-xs font-semibold text-red-500 hover:underline cursor-pointer disabled:opacity-50"
                        >
                          Clear all
                        </button>
                      </div>
                    </div>

                    <div
                      className={`grid gap-2 ${
                        mediaAttachments.length === 1
                          ? 'grid-cols-1'
                          : mediaAttachments.length <= 4
                            ? 'grid-cols-2'
                            : 'grid-cols-3 sm:grid-cols-4 md:grid-cols-5 max-h-[300px] overflow-y-auto pr-1'
                      }`}
                    >
                      {mediaAttachments.map((item) => (
                        <div
                          key={item.id}
                          className={`relative group rounded-lg overflow-hidden border bg-zinc-900/10 ${
                            isAnonSpace ? 'border-[#2C233F]' : 'border-[#E4E6EB]'
                          } ${
                            mediaAttachments.length === 1
                              ? 'flex items-center justify-center'
                              : mediaAttachments.length <= 4
                                ? 'aspect-[4/3]'
                                : 'aspect-square'
                          }`}
                        >
                          {item.type === 'image' && item.previewUrl ? (
                            <img
                              src={item.previewUrl}
                              alt="Uploaded picture preview"
                              className={
                                mediaAttachments.length === 1
                                  ? 'max-h-[460px] w-auto max-w-full object-contain'
                                  : 'w-full h-full object-cover'
                              }
                            />
                          ) : item.previewUrl ? (
                            <video
                              src={item.previewUrl}
                              onPlay={(e) => {
                                const video = e.currentTarget as HTMLVideoElement;
                                video.muted = false;
                                video.volume = 1;
                              }}
                              loop
                              playsInline
                              controls
                              preload="auto"
                              className="w-full h-full max-h-[420px] object-contain bg-zinc-950"
                            />
                          ) : null}

                          {item.file.size > 0 && mediaAttachments.length <= 4 && (
                            <div className="pointer-events-none absolute bottom-1.5 left-1.5 rounded-md bg-black/65 px-2 py-0.5 text-[11px] font-mono text-white/95 tabular-nums">
                              {formatBytes(item.file.size)}
                            </div>
                          )}

                          <button
                            type="button"
                            onClick={() => handleRemoveAttachment(item.id)}
                            disabled={isPublishing}
                            aria-label="Remove media"
                            className="absolute top-1 right-1 w-6 h-6 rounded-full bg-zinc-950/75 hover:bg-zinc-950 text-white flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <X className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Staged Document Previews */}
              <AnimatePresence>
                {docAttachments.length > 0 && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    className="mt-3 space-y-2"
                  >
                    {docAttachments.map((item) => {
                      const meta = getDocumentMeta(item.file.name);
                      return (
                        <div
                          key={item.id}
                          className={`flex items-center justify-between gap-3 px-3 py-2 rounded-xl border ${
                            isAnonSpace
                              ? 'border-[#2C233F] bg-[#0E0B16]'
                              : 'border-[#E4E6EB] dark:border-zinc-800 bg-[#F7F8FA] dark:bg-zinc-950'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`inline-flex items-center justify-center gap-1 px-2 py-1 rounded-md border text-xs font-mono font-semibold shrink-0 ${meta.badgeBg} ${meta.badgeText}`}
                            >
                              <DocumentKindIcon kind={meta.kind} />
                              <span>{meta.label}</span>
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-medium truncate dark:text-white">{item.file.name}</p>
                              <p className="text-xs font-mono opacity-80 dark:text-zinc-200 tabular-nums">
                                {formatBytes(item.file.size)}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveAttachment(item.id)}
                            disabled={isPublishing}
                            aria-label={`Remove ${item.file.name}`}
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center dark:text-zinc-200 hover:text-red-500 rounded-lg transition-colors shrink-0 cursor-pointer"
                          >
                            <X className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>

              <AnimatePresence>
                {composerError && (
                  <motion.p
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    role="alert"
                    className="mt-3 text-sm text-red-700 dark:text-red-200 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2"
                  >
                    {composerError}
                  </motion.p>
                )}
              </AnimatePresence>

              {/* Hairline Composer Action Bar */}
              <div
                className={`mt-3 pt-2.5 border-t flex flex-wrap items-center justify-between gap-2 ${
                  isAnonSpace ? 'border-[#2C233F]' : 'border-black/[0.08] dark:border-white/[0.10]'
                }`}
              >
                <div className="flex flex-wrap items-center gap-1">
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files) addFilesToComposer(e.target.files);
                      e.target.value = '';
                    }}
                  />
                  <input
                    ref={videoInputRef}
                    type="file"
                    accept="video/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files) addFilesToComposer(e.target.files);
                      e.target.value = '';
                    }}
                  />
                  <input
                    ref={documentInputRef}
                    type="file"
                    accept={DOCUMENT_ACCEPT_ATTR}
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files) addFilesToComposer(e.target.files);
                      e.target.value = '';
                    }}
                  />

                  {canUploadMedia && (
                    <>
                      <button
                        type="button"
                        disabled={isPublishing || attachments.length >= MAX_FEED_MEDIA_COUNT}
                        onClick={() => imageInputRef.current?.click()}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs sm:text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                          isAnonSpace
                            ? 'text-zinc-100 hover:bg-[#1E182D]'
                            : 'text-[#4A353C] dark:text-zinc-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.07]'
                        }`}
                      >
                        <ImagePlus className="w-5 h-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                        <span>Photo</span>
                      </button>

                      <button
                        type="button"
                        disabled={isPublishing || attachments.length >= MAX_FEED_MEDIA_COUNT}
                        onClick={() => videoInputRef.current?.click()}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs sm:text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                          isAnonSpace
                            ? 'text-zinc-100 hover:bg-[#1E182D]'
                            : 'text-[#4A353C] dark:text-zinc-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.07]'
                        }`}
                      >
                        <VideoIcon className="w-5 h-5 text-[#9F1239] dark:text-rose-400" aria-hidden="true" />
                        <span>Video</span>
                      </button>

                      <button
                        type="button"
                        disabled={isPublishing || attachments.length >= MAX_FEED_MEDIA_COUNT}
                        onClick={() => documentInputRef.current?.click()}
                        title="Attach PDF, Word, Excel, or PowerPoint files"
                        className={`inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs sm:text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                          isAnonSpace
                            ? 'text-zinc-100 hover:bg-[#1E182D]'
                            : 'text-[#4A353C] dark:text-zinc-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.07]'
                        }`}
                      >
                        <Paperclip className="w-5 h-5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                        <span>File</span>
                      </button>
                    </>
                  )}

                  {/* Clicking Anonymous switches the dashboard straight into Anonymous Mode (or back to Public Feed) */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isAnonSpace}
                    disabled={isPublishing || !canPostAnonymously}
                    title={
                      !canPostAnonymously
                        ? 'Anonymous posting is disabled by Admin'
                        : isAnonSpace
                          ? 'Switch back to Public Feed'
                          : 'Switch to Anonymous Feed'
                    }
                    onClick={() =>
                      canPostAnonymously && switchFeedSpace(isAnonSpace ? 'public' : 'anonymous')
                    }
                    className={`inline-flex items-center gap-1.5 px-2.5 py-2 min-h-[40px] text-xs sm:text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                      isAnonSpace
                        ? 'bg-[#2D141B] text-[#F6DF8D] ring-1 ring-[#F6DF8D]/30'
                        : 'text-[#4A353C] dark:text-zinc-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.07]'
                    }`}
                  >
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                    <span className="hidden sm:inline">
                      {isAnonSpace ? 'Exit Anonymous' : 'Anonymous'}
                    </span>
                  </button>

                  {caption.trim().length > 0 && (
                    <button
                      type="button"
                      disabled={isPublishing}
                      onClick={handleSaveDraft}
                      title="Save post to drafts"
                      className={`inline-flex items-center gap-1.5 px-2.5 py-2 min-h-[40px] text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        isAnonSpace
                          ? 'text-zinc-100 hover:bg-[#1E182D]'
                          : 'text-[#4A353C] dark:text-zinc-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.07]'
                      }`}
                    >
                      <FileEdit className="w-4 h-4" aria-hidden="true" />
                      <span className="hidden sm:inline">Save Draft</span>
                    </button>
                  )}

                  {drafts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowDraftsDrawer((prev) => !prev)}
                      className={`inline-flex items-center gap-1 px-2.5 py-2 min-h-[40px] text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        showDraftsDrawer
                          ? 'bg-[#881337]/12 text-[#881337] dark:text-rose-300'
                          : isAnonSpace
                            ? 'text-[#F6DF8D] hover:bg-[#1E182D]'
                            : 'text-[#881337] dark:text-rose-300 hover:bg-[#881337]/10 dark:hover:bg-rose-500/15'
                      }`}
                    >
                      <span>Drafts ({drafts.length})</span>
                    </button>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={!canSubmit}
                  className={`w-full min-[380px]:w-auto min-[380px]:ml-auto inline-flex items-center justify-center gap-2 px-5 py-2 min-h-[44px] sm:min-h-[40px] text-sm font-semibold rounded-full transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 ${
                    isAnonSpace
                      ? 'bg-[#F6DF8D] text-[#140F1C] hover:bg-[#F8E7A6]'
                      : 'text-white bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 shadow-sm disabled:bg-none disabled:bg-black/[0.08] dark:disabled:bg-white/[0.1] disabled:text-[#6B5058] dark:disabled:text-zinc-500'
                  }`}
                >
                  {isPublishing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>{uploadProgressText ?? 'Posting...'}</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" aria-hidden="true" />
                      <span>{isAnonSpace ? `Post as ${anonNickname || 'Anonymous'}` : 'Post'}</span>
                    </>
                  )}
                </button>
              </div>
            </motion.form>

            {/* Feed Posts Stream */}
            <div>
              {isLoading ? (
                <div className="space-y-4" aria-label="Loading feed posts">
                  {[0, 1, 2].map((idx) => (
                    <div key={idx} className={`rounded-xl p-4 sm:p-5 space-y-3 ${cardSurface}`}>
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full glass-subtle opacity-70" />
                        <div className="space-y-1.5 flex-1">
                          <div className="h-3.5 w-32 glass-subtle opacity-70 rounded" />
                          <div className="h-3 w-44 glass-subtle opacity-55 rounded" />
                        </div>
                      </div>
                      <div className="h-4 w-3/4 glass-subtle opacity-60 rounded" />
                      <div className="h-52 w-full glass-subtle opacity-55 rounded-xl" />
                      <div className="grid grid-cols-3 gap-2 pt-2">
                        <div className="h-8 glass-subtle opacity-45 rounded-lg" />
                        <div className="h-8 glass-subtle opacity-45 rounded-lg" />
                        <div className="h-8 glass-subtle opacity-45 rounded-lg" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : filteredPosts.length === 0 ? (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
                  className={`rounded-xl px-6 py-12 text-center space-y-3 ${cardSurface}`}
                >
                  <div
                    className={`w-12 h-12 rounded-full flex items-center justify-center mx-auto ${
                      isAnonSpace ? 'bg-[#2D141B] text-[#F6DF8D]' : 'bg-[#E7F3FF] dark:bg-sky-950/60 text-[#1877F2]'
                    }`}
                  >
                    {isAnonSpace ? (
                      <EyeOff className="w-5 h-5" aria-hidden="true" />
                    ) : searchQuery.trim() ? (
                      <Search className="w-5 h-5" aria-hidden="true" />
                    ) : filterMode === 'videos' ? (
                      <Film className="w-5 h-5" aria-hidden="true" />
                    ) : filterMode === 'files' ? (
                      <FileText className="w-5 h-5" aria-hidden="true" />
                    ) : (
                      <ImageIcon className="w-5 h-5" aria-hidden="true" />
                    )}
                  </div>
                  <div>
                    <h2 className="text-lg sm:text-xl font-bold mb-1">
                      {activeSpacePosts.length === 0
                        ? isAnonSpace
                          ? 'No anonymous posts yet'
                          : 'Your ONEWALL feed is quiet'
                        : searchQuery.trim()
                          ? `No matches for "${searchQuery.trim()}"`
                          : 'No posts match this filter'}
                    </h2>
                    <p
                      className={`text-sm max-w-md mx-auto ${
                        isAnonSpace ? 'text-zinc-200' : 'text-[#65676B] dark:text-zinc-200'
                      }`}
                    >
                      {activeSpacePosts.length === 0
                        ? isAnonSpace
                          ? 'Share your first anonymous thought, photo, video, or link above.'
                          : 'Start the conversation by sharing a post, story, or link above.'
                        : 'Try clearing your search query or switching back to All posts.'}
                    </p>
                  </div>
                  {(searchQuery.trim() || filterMode !== 'all') && (
                    <button
                      type="button"
                      onClick={() => {
                        onSearchChange('');
                        onFilterChange('all');
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1877F2] hover:bg-[#166FE5] text-white text-xs font-semibold cursor-pointer"
                    >
                      Reset Filters
                    </button>
                  )}
                </motion.div>
              ) : (
                <div className="space-y-4">
                  <AnimatePresence initial={false}>
                    {paginatedPosts.flatMap((post, postIndex) => {
                      const showInlineAdAfterPost =
                        (paginatedPosts.length >= 3 && postIndex === 2) ||
                        (paginatedPosts.length > 0 &&
                          paginatedPosts.length < 3 &&
                          postIndex === paginatedPosts.length - 1);
                      const isOwn = post.user_id === user.id;
                      const isAnon =
                        Boolean(post.is_anonymous) || post.author_name === 'Anonymous';
                      const resolvedPostAuthor = resolvePublicAuthor(
                        post.user_id,
                        post.author_name,
                        post.author_avatar,
                      );
                      const authorLabel = isAnon
                        ? resolveAnonDisplayLabel(post.author_name, isOwn)
                        : resolvedPostAuthor.name;
                      const postIsOwner =
                        !isAnon &&
                        (Boolean(post.author_is_owner) ||
                          Boolean(verificationMap[post.user_id]?.is_owner) ||
                          Boolean(membersMap?.[post.user_id]?.is_owner) ||
                          (isOwn && isOwner));
                      const postIsDeveloper =
                        !isAnon &&
                        (Boolean(verificationMap[post.user_id]?.is_developer) ||
                          Boolean(membersMap?.[post.user_id]?.is_developer) ||
                          developerUserIds.includes(post.user_id) ||
                          (isOwn && isDeveloper));
                      const postIsVerified =
                        !isAnon &&
                        (Boolean(post.author_is_verified) ||
                          Boolean(verificationMap[post.user_id]?.is_verified) ||
                          Boolean(membersMap?.[post.user_id]?.is_verified) ||
                          (isOwn && isVerified));
                      const { quote: displayQuote, repost } = parseFeedRepostCaption(post.caption);
                      const images = post.media.filter((m) => m.type === 'image');
                      const videos = post.media.filter((m) => m.type === 'video');
                      const documents = post.media.filter((m) => m.type === 'document');
                      const isOwnerPost = postIsOwner;
                      const isHighlighted = selectedPostId === post.id;
                      const isShortStatusOnly =
                        !repost &&
                        post.media.length === 0 &&
                        displayQuote.trim().length > 0 &&
                        displayQuote.trim().length <= 115;

                      const liveOrigRepost = repost ? postsById.get(repost.id) : undefined;
                      const repostAuthorIsOwner =
                        repost && !repost.isAnonymous
                          ? Boolean(repost.isOwner) ||
                            (repost.userId ? Boolean(verificationMap[repost.userId]?.is_owner) : false)
                          : false;
                      const repostAuthorIsDeveloper =
                        repost && !repost.isAnonymous && repost.userId
                          ? Boolean(verificationMap[repost.userId]?.is_developer) ||
                            Boolean(membersMap?.[repost.userId]?.is_developer) ||
                            developerUserIds.includes(repost.userId)
                          : false;
                      const repostAuthorIsVerified =
                        repost && !repost.isAnonymous
                          ? Boolean(repost.isVerified) ||
                            (repost.userId ? Boolean(verificationMap[repost.userId]?.is_verified) : false)
                          : false;
                      const repostDisplayAuthor = repost
                        ? repost.isAnonymous
                          ? resolveAnonDisplayLabel(
                              liveOrigRepost?.author_name || repost.author,
                              Boolean(liveOrigRepost && liveOrigRepost.user_id === user.id),
                            )
                          : resolvePublicAuthor(
                              repost.userId,
                              liveOrigRepost?.author_name || repost.author,
                              repost.avatar,
                            ).name
                        : '';
                      const repostAvatar =
                        repost && !repost.isAnonymous
                          ? resolvePublicAuthor(repost.userId, repost.author, repost.avatar).avatar
                          : null;
                      const repostImages = (repost?.media ?? []).filter((m) => m.type === 'image');
                      const repostVideos = (repost?.media ?? []).filter((m) => m.type === 'video');
                      const repostDocs = (repost?.media ?? []).filter((m) => m.type === 'document');
                      const summaryPreview = summarizeSharedPostPreview(post.caption);

                      const postCardNode = (
                        <motion.article
                          key={post.id}
                          ref={(el) => {
                            postRefs.current[post.id] = el;
                          }}
                          layout="position"
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, scale: 0.98 }}
                          transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                          className={`rounded-2xl overflow-hidden transition-colors ${cardSurface} ${
                            isHighlighted
                              ? isAnonSpace
                                ? 'ring-2 ring-[#F6DF8D]'
                                : 'ring-2 ring-[#881337] dark:ring-rose-400'
                              : isOwnerPost
                                ? 'ring-1 ring-amber-400/65 bg-gradient-to-b from-amber-50/45 via-transparent to-transparent dark:from-amber-950/25 dark:via-transparent dark:to-transparent'
                                : ''
                          }`}
                        >
                          {pinnedFeedPostId === post.id && (
                            <div className="px-4 py-2 bg-[#881337]/12 dark:bg-rose-500/15 backdrop-blur-md border-b border-[#881337]/20 dark:border-rose-400/20 text-[#881337] dark:text-rose-200 text-xs font-bold flex items-center gap-2">
                              <Pin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              <span>Pinned to Top by Admin</span>
                            </div>
                          )}

                          {isOwnerPost && (
                            <div className="px-4 py-2 bg-amber-500/12 dark:bg-amber-400/12 backdrop-blur-md border-b border-amber-500/20 dark:border-amber-400/20 text-amber-900 dark:text-amber-200 text-xs font-bold flex items-center gap-2">
                              <Crown className="w-4 h-4 text-amber-700 dark:text-amber-300 shrink-0" aria-hidden="true" />
                              <span>Official Announcement</span>
                            </div>
                          )}

                          {/* Instagram × Facebook Post Header */}
                          <div className="px-4 pt-3.5 pb-2.5 flex items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              {isAnon ? (
                                <AnonymousPixelAvatar
                                  seedId={post.user_id || post.id}
                                  alt={authorLabel}
                                  className="w-10 h-10 rounded-full border border-[#F6DF8D]/35 bg-[#1A102B]"
                                />
                              ) : (() => {
                                const authorStoryIdx = storyGroupIndexByUserId.get(post.user_id);
                                const hasActiveStory = authorStoryIdx !== undefined;
                                return hasActiveStory ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setIsStoryPaused(false);
                                      setShowStoryViewersSheet(false);
                                      setStoryProgress(0);
                                      setStoryReplyText('');
                                      setViewerState({ groupIndex: authorStoryIdx, storyIndex: 0 });
                                    }}
                                    title={`View ${authorLabel}'s story`}
                                    className="p-[2px] rounded-full ig-story-ring cursor-pointer hover:scale-[1.03] transition-transform shrink-0"
                                  >
                                    <span className="block p-[1.5px] rounded-full ig-story-ring-inner">
                                      <AvatarBadge
                                        avatarUrl={resolvedPostAuthor.avatar}
                                        name={authorLabel}
                                        size="md"
                                      />
                                    </span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => onOpenProfile(post.user_id)}
                                    title={`View ${authorLabel}'s timeline`}
                                    className="rounded-full cursor-pointer hover:opacity-90 transition-opacity shrink-0"
                                  >
                                    <AvatarBadge
                                      avatarUrl={resolvedPostAuthor.avatar}
                                      name={authorLabel}
                                      size="md"
                                    />
                                  </button>
                                );
                              })()}

                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {isAnon ? (
                                    <span
                                      className={`text-[15px] font-semibold break-words leading-snug ${
                                        isAnonSpace ? 'text-zinc-100' : 'text-[#050505] dark:text-white'
                                      }`}
                                    >
                                      {authorLabel}
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => onOpenProfile(post.user_id)}
                                      className="text-[15px] font-semibold text-[#050505] dark:text-white hover:underline break-words leading-snug text-left cursor-pointer"
                                    >
                                      {authorLabel}
                                    </button>
                                  )}
                                  <UserBadges
                                    isOwner={postIsOwner}
                                    isDeveloper={postIsDeveloper}
                                    isVerified={postIsVerified}
                                    isAnonymous={isAnon}
                                    compact
                                  />
                                  {repost && (
                                    <span
                                      className={`text-[13px] font-normal ${
                                        isAnonSpace
                                          ? 'text-zinc-200'
                                          : 'text-[#65676B] dark:text-zinc-200'
                                      }`}
                                    >
                                      shared{' '}
                                      {repost.isAnonymous || !repost.userId ? (
                                        <span className="font-semibold text-[#050505] dark:text-white">
                                          {repost.isAnonymous
                                            ? repostDisplayAuthor && repostDisplayAuthor !== 'Anonymous'
                                              ? `${repostDisplayAuthor}'s post`
                                              : 'an anonymous post'
                                            : `${repostDisplayAuthor}'s post`}
                                        </span>
                                      ) : (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() => onOpenProfile(repost.userId)}
                                            className="font-semibold text-[#050505] dark:text-white hover:underline cursor-pointer"
                                          >
                                            {repostDisplayAuthor}
                                          </button>
                                          &apos;s post
                                        </>
                                      )}
                                    </span>
                                  )}
                                  {isAnon && isOwner && (
                                    <button
                                      type="button"
                                      onClick={() => onOpenProfile(post.user_id)}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-[11px] font-mono font-semibold text-amber-950 hover:bg-amber-200 cursor-pointer"
                                      title="Admin view: real anonymous poster"
                                    >
                                      <span>
                                        Admin:{' '}
                                        {membersMap?.[post.user_id]?.display_name ||
                                          `User ${post.user_id.slice(0, 8)}`}
                                      </span>
                                    </button>
                                  )}
                                  {!isOwn && !isAnon && (
                                    <button
                                      type="button"
                                      onClick={() => onToggleFollow(post.user_id)}
                                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[13px] font-semibold rounded-md transition-colors cursor-pointer ${
                                        myFollowingIds.has(post.user_id)
                                          ? 'text-[#65676B] dark:text-zinc-400 hover:text-[#1C1014] dark:hover:text-zinc-200'
                                          : 'text-[#881337] dark:text-rose-400 hover:underline'
                                      }`}
                                    >
                                      <span aria-hidden="true" className="text-[#6B5058] dark:text-zinc-500">·</span>
                                      {myFollowingIds.has(post.user_id) ? (
                                        <span>
                                          {myFollowerIds.has(post.user_id) ? 'Friends' : 'Following'}
                                        </span>
                                      ) : (
                                        <span>Follow</span>
                                      )}
                                    </button>
                                  )}
                                </div>

                                <div
                                  className={`flex flex-wrap items-center gap-1 text-[12px] mt-0.5 ${
                                    isAnonSpace ? 'text-zinc-300' : 'text-[#65676B] dark:text-zinc-400'
                                  }`}
                                  title={formatFullDateTime(post.created_at)}
                                >
                                  <span>{formatRelativeOrClock(post.created_at)}</span>
                                  <span aria-hidden="true">·</span>
                                  {isAnon ? (
                                    <EyeOff className="w-3 h-3" aria-hidden="true" />
                                  ) : (
                                    <Globe className="w-3 h-3" aria-hidden="true" />
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                                {/* Safety & Moderation Menu (Report / Mute / Block) */}
                                {!isOwn && (
                                  <div data-post-menu-root className="relative">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setOpenMenuPostId((prev) =>
                                          prev === post.id ? null : post.id,
                                        )
                                      }
                                      aria-label="Post options"
                                      className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                                        isAnonSpace
                                          ? 'text-zinc-300 hover:bg-[#1E182D]'
                                          : 'text-[#65676B] dark:text-zinc-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.08]'
                                      }`}
                                    >
                                      <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
                                    </button>

                                    {openMenuPostId === post.id && (
                                      <div
                                        className={`absolute right-0 top-full mt-1 w-48 rounded-xl border py-1 z-30 ${
                                          isAnonSpace
                                            ? 'bg-[#1A1426]/92 backdrop-blur-2xl border-[#2C233F] text-white shadow-xl'
                                            : 'glass-modal text-[#1C1014] dark:text-white'
                                        }`}
                                      >
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setOpenMenuPostId(null);
                                            setReportTarget({
                                              targetType: 'post',
                                              targetId: post.id,
                                              targetAuthorId: post.user_id,
                                              targetAuthorName: authorLabel,
                                              targetExcerpt:
                                                summaryPreview || `${post.media.length} attachment(s)`,
                                            });
                                          }}
                                          className="w-full px-3 py-2 text-left text-xs font-semibold flex items-center gap-2 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                                        >
                                          <Flag className="w-3.5 h-3.5 text-amber-600" />
                                          <span>Report Post</span>
                                        </button>
                                        {!isAnon && (
                                          <>
                                            <button
                                              type="button"
                                              onClick={() => {
                                                const muted = toggleMuteUser(post.user_id);
                                                setOpenMenuPostId(null);
                                                showToast({
                                                  type: 'info',
                                                  title: muted
                                                    ? `Muted ${authorLabel}`
                                                    : `Unmuted ${authorLabel}`,
                                                  message: muted
                                                    ? 'Their posts are now hidden from your feed.'
                                                    : undefined,
                                                });
                                              }}
                                              className="w-full px-3 py-2 text-left text-xs font-semibold flex items-center gap-2 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                                            >
                                              <VolumeX className="w-3.5 h-3.5 text-zinc-500" />
                                              <span>Mute {authorLabel}</span>
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => {
                                                const blocked = toggleBlockUser(post.user_id);
                                                setOpenMenuPostId(null);
                                                showToast({
                                                  type: 'warning',
                                                  title: blocked
                                                    ? `Blocked ${authorLabel}`
                                                    : `Unblocked ${authorLabel}`,
                                                  message: blocked
                                                    ? 'Posts and messages from this account are hidden.'
                                                    : undefined,
                                                });
                                              }}
                                              className="w-full px-3 py-2 text-left text-xs font-semibold text-red-600 dark:text-red-400 flex items-center gap-2 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                                            >
                                              <Ban className="w-3.5 h-3.5" />
                                              <span>Block {authorLabel}</span>
                                            </button>
                                          </>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                )}

                              {isOwner && onTogglePinPost && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onTogglePinPost(pinnedFeedPostId === post.id ? null : post.id)
                                  }
                                  title={pinnedFeedPostId === post.id ? 'Unpin from top' : 'Pin post to top'}
                                  aria-label={pinnedFeedPostId === post.id ? 'Unpin post' : 'Pin post to top'}
                                  className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                                    pinnedFeedPostId === post.id
                                      ? 'bg-[#881337] text-white'
                                      : isAnonSpace
                                        ? 'text-zinc-300 hover:bg-[#1E182D]'
                                        : 'text-[#65676B] dark:text-zinc-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.08]'
                                  }`}
                                >
                                  <Pin className="w-4 h-4" aria-hidden="true" />
                                </button>
                              )}

                              {(isOwn || isOwner) && (
                                <AnimatePresence mode="wait" initial={false}>
                                  {confirmDeleteId === post.id ? (
                                    <motion.div
                                      key="confirm"
                                      initial={{ opacity: 0, scale: 0.96 }}
                                      animate={{ opacity: 1, scale: 1 }}
                                      exit={{ opacity: 0, scale: 0.96 }}
                                      className="flex items-center gap-1"
                                    >
                                      <button
                                        type="button"
                                        onClick={() => handleConfirmDeletePost(post)}
                                        disabled={deletingPostId === post.id}
                                        className="px-2.5 py-1 min-h-[34px] text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                                      >
                                        {deletingPostId === post.id ? 'Deleting...' : 'Delete'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteId(null)}
                                        disabled={deletingPostId === post.id}
                                        className="px-2 py-1 min-h-[34px] text-xs font-medium text-[#65676B] dark:text-zinc-200 glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </motion.div>
                                  ) : (
                                    <motion.button
                                      key="trash"
                                      type="button"
                                      onClick={() => setConfirmDeleteId(post.id)}
                                      whileTap={{ scale: 0.94 }}
                                      aria-label="Delete post"
                                      className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                                        isAnonSpace
                                          ? 'text-zinc-300 hover:text-red-400 hover:bg-red-950/50'
                                          : 'text-[#65676B] dark:text-zinc-200 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40'
                                      }`}
                                    >
                                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                                    </motion.button>
                                  )}
                                </AnimatePresence>
                              )}
                            </div>
                          </div>

                          {/* Post Text Caption with @mentions, #hashtags & URLs */}
                          {displayQuote && (
                            <div className="px-4 pb-3.5">
                              <ExpandableText
                                text={displayQuote}
                                maxChars={320}
                                maxLines={6}
                                darkSurface={isAnonSpace}
                                membersMap={membersMap}
                                onOpenProfile={onOpenProfile}
                                onHashtagClick={(tag) => {
                                  onSearchChange(tag);
                                  feedScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                                }}
                                className={
                                  isShortStatusOnly
                                    ? `text-[18px] sm:text-[21px] leading-[1.42] font-normal ${
                                        isAnonSpace
                                          ? 'text-white'
                                          : 'text-[#1C1014] dark:text-zinc-100'
                                      }`
                                    : `text-[15px] leading-[1.58] ${
                                        isAnonSpace
                                          ? 'text-zinc-100'
                                          : 'text-[#1C1014] dark:text-zinc-100'
                                      }`
                                }
                              />
                            </div>
                          )}

                          {/* Rich Link Previews (Deduplicated URLs, respecting author dismissal) */}
                          {showLinkPreviews && (() => {
                            const postUrls = extractUniqueUrls(displayQuote, 3);
                            const dismissedForPost = new Set(dismissedPreviewsMap[post.id] ?? []);
                            const visibleUrls = postUrls.filter((u) => !dismissedForPost.has(u));
                            if (visibleUrls.length === 0) return null;
                            return (
                              <div className="px-4 pb-3 space-y-2">
                                {visibleUrls.map((url) => (
                                  <LinkPreviewCard
                                    key={url}
                                    url={url}
                                    darkSurface={isAnonSpace}
                                    membersMap={membersMap}
                                    onOpenProfile={onOpenProfile}
                                  />
                                ))}
                              </div>
                            );
                          })()}

                          {/* Facebook-Style Embedded Original Post Card (shows Original Poster, Timestamp, Caption & Media) */}
                          {repost && (
                            <div className="px-4 pb-3">
                              <div
                                className={`rounded-xl border overflow-hidden ${
                                  isAnonSpace
                                    ? 'border-[#2C233F] bg-[#0E0B16]'
                                    : 'border-[#CED0D4] dark:border-zinc-700 bg-white dark:bg-zinc-950/75'
                                }`}
                              >
                                <div className="px-3.5 pt-3 pb-2 flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    {repost.isAnonymous ? (
                                      <AnonymousPixelAvatar
                                        seedId={repost.pixelSeed || repost.id}
                                        alt={repostDisplayAuthor}
                                        className="w-9 h-9 rounded-full border border-[#F6DF8D]/35 bg-[#1A102B]"
                                      />
                                    ) : repost.userId ? (
                                      <button
                                        type="button"
                                        onClick={() => onOpenProfile(repost.userId)}
                                        className="rounded-full shrink-0 cursor-pointer hover:opacity-90"
                                      >
                                        <AvatarBadge
                                          avatarUrl={repostAvatar}
                                          name={repostDisplayAuthor}
                                          size="sm"
                                        />
                                      </button>
                                    ) : (
                                      <AvatarBadge
                                        avatarUrl={repostAvatar}
                                        name={repostDisplayAuthor}
                                        size="sm"
                                      />
                                    )}

                                    <div className="min-w-0 flex-1">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        {repost.isAnonymous || !repost.userId ? (
                                          <span className="text-[15px] font-bold text-[#050505] dark:text-white break-words leading-snug">
                                            {repostDisplayAuthor}
                                          </span>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => onOpenProfile(repost.userId)}
                                            className="text-[15px] font-bold text-[#050505] dark:text-white hover:underline break-words leading-snug text-left cursor-pointer"
                                          >
                                            {repostDisplayAuthor}
                                          </button>
                                        )}
                                        <UserBadges
                                          isOwner={repostAuthorIsOwner}
                                          isDeveloper={repostAuthorIsDeveloper}
                                          isVerified={repostAuthorIsVerified}
                                          isAnonymous={repost.isAnonymous}
                                          compact
                                        />
                                      </div>
                                      <div className="flex items-center gap-1 text-[13px] text-[#65676B] dark:text-zinc-200">
                                        <span>
                                          {repost.createdAt
                                            ? formatRelativeOrClock(repost.createdAt)
                                            : 'Original post'}
                                        </span>
                                        <span aria-hidden="true">·</span>
                                        {repost.isAnonymous ? (
                                          <EyeOff className="w-3 h-3" aria-hidden="true" />
                                        ) : (
                                          <Globe className="w-3 h-3" aria-hidden="true" />
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                </div>

                                {repost.caption && (
                                  <div className="px-3.5 pb-2.5">
                                    <ExpandableText
                                      text={repost.caption}
                                      maxChars={260}
                                      maxLines={5}
                                      membersMap={membersMap}
                                      onOpenProfile={onOpenProfile}
                                      onHashtagClick={(tag) => {
                                        onSearchChange(tag);
                                        feedScrollRef.current?.scrollTo({
                                          top: 0,
                                          behavior: 'smooth',
                                        });
                                      }}
                                      className="text-[15px] leading-[1.48] text-[#050505] dark:text-white"
                                    />
                                  </div>
                                )}

                                {repostImages.length > 0 && (
                                  <div
                                    className={`grid gap-0.5 border-t ${
                                      isAnonSpace
                                        ? 'border-[#2C233F]'
                                        : 'border-[#E4E6EB] dark:border-zinc-800'
                                    } ${
                                      repostImages.length === 1
                                        ? 'grid-cols-1'
                                        : 'grid-cols-2'
                                    }`}
                                  >
                                    {repostImages.slice(0, 4).map((img, idx) => {
                                      const extra = repostImages.length - 4;
                                      const showMore = idx === 3 && extra > 0;
                                      return (
                                        <div
                                          key={`${post.id}-rep-img-${idx}`}
                                          role="button"
                                          tabIndex={0}
                                          onClick={() =>
                                            setLightbox({
                                              images: repostImages.map((item) => ({
                                                url: item.url,
                                                alt: repost.caption || 'Shared picture',
                                              })),
                                              index: idx,
                                            })
                                          }
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter' || e.key === ' ') {
                                              e.preventDefault();
                                              setLightbox({
                                                images: repostImages.map((item) => ({
                                                  url: item.url,
                                                  alt: repost.caption || 'Shared picture',
                                                })),
                                                index: idx,
                                              });
                                            }
                                          }}
                                          className={`relative overflow-hidden bg-zinc-950/10 dark:bg-zinc-950 cursor-zoom-in group/img ${
                                            repostImages.length === 1
                                              ? 'max-h-[460px] flex justify-center'
                                              : 'aspect-[4/3]'
                                          }`}
                                        >
                                          <img
                                            src={img.url}
                                            alt={repost.caption || `Shared picture ${idx + 1}`}
                                            referrerPolicy="no-referrer"
                                            loading="lazy"
                                            className={
                                              repostImages.length === 1
                                                ? 'w-full max-h-[460px] object-contain mx-auto'
                                                : 'w-full h-full object-cover'
                                            }
                                          />
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              handleCopyFeedPicture(img.url, img.name);
                                            }}
                                            title="Copy picture for chat"
                                            aria-label="Copy picture"
                                            className="absolute top-2.5 right-2.5 z-10 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full glass-icon-overlay text-[11px] font-semibold cursor-pointer"
                                          >
                                            {copiedPictureUrl === img.url ? (
                                              <>
                                                <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                                                <span>Copied</span>
                                              </>
                                            ) : (
                                              <>
                                                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                                                <span>Copy</span>
                                              </>
                                            )}
                                          </button>
                                          {showMore && (
                                            <div className="absolute inset-0 bg-black/55 flex flex-col items-center justify-center text-white">
                                              <span className="text-xl font-bold tabular-nums">
                                                +{extra}
                                              </span>
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}

                                {repostVideos.length > 0 && (
                                  <div className="space-y-1 border-t border-zinc-800 bg-zinc-950">
                                    {repostVideos.map((vid, idx) => (
                                      <AutoPlayVideo
                                        key={`${post.id}-rep-vid-${idx}`}
                                        src={vid.url}
                                        className="w-full max-h-[440px] bg-zinc-950"
                                      />
                                    ))}
                                  </div>
                                )}

                                {repostDocs.length > 0 && (
                                  <div className="px-3.5 pb-3 pt-1 space-y-1.5">
                                    {repostDocs.map((doc, idx) => {
                                      const meta = getDocumentMeta(doc.name, doc.ext);
                                      return (
                                        <a
                                          key={`${post.id}-rep-doc-${idx}`}
                                          href={doc.url}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border ${
                                            isAnonSpace
                                              ? 'border-[#2C233F] bg-[#161221]'
                                              : 'border-[#E4E6EB] dark:border-zinc-800 bg-[#F7F8FA] dark:bg-zinc-900'
                                          }`}
                                        >
                                          <div className="flex items-center gap-2 min-w-0">
                                            <span
                                              className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-mono font-semibold shrink-0 ${meta.badgeBg} ${meta.badgeText}`}
                                            >
                                              <DocumentKindIcon kind={meta.kind} />
                                              <span>{meta.label}</span>
                                            </span>
                                            <span className="text-xs font-semibold truncate dark:text-white">
                                              {doc.name}
                                            </span>
                                          </div>
                                          <ExternalLink
                                            className="w-3.5 h-3.5 text-[#1877F2] dark:text-sky-400 shrink-0"
                                            aria-hidden="true"
                                          />
                                        </a>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            </div>
                          )}

                          {/* Multi-Photo Collage Grid (1 to 100 photos) */}
                          {images.length > 0 && (() => {
                            const maxVisible = images.length >= 5 ? 5 : images.length;
                            const visibleImages = images.slice(0, maxVisible);
                            const extraCount = Math.max(0, images.length - 5);
                            const borderToken = isAnonSpace
                              ? 'border-[#2C233F] bg-[#0E0B16]'
                              : 'border-[#E4E6EB] dark:border-zinc-800 bg-white dark:bg-zinc-900';

                            if (visibleImages.length === 1) {
                              const img = visibleImages[0];
                              const imgKey = `${post.id}-${img.url}-0`;
                              const isBroken = brokenImages[imgKey];
                              const orientation = imageOrientations[imgKey];

                              return (
                                <div
                                  role="button"
                                  tabIndex={0}
                                  onClick={() =>
                                    setLightbox({
                                      images: images.map((item) => ({
                                        url: item.url,
                                        alt: displayQuote || 'Feed picture',
                                      })),
                                      index: 0,
                                    })
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      setLightbox({
                                        images: images.map((item) => ({
                                          url: item.url,
                                          alt: displayQuote || 'Feed picture',
                                        })),
                                        index: 0,
                                      });
                                    }
                                  }}
                                  className={`relative w-full overflow-hidden border-y cursor-zoom-in block group/img ${
                                    isAnonSpace ? 'border-[#2C233F] bg-[#0E0B16]' : 'border-[#E4E6EB] dark:border-zinc-800'
                                  } ${
                                    orientation === 'portrait'
                                      ? isAnonSpace
                                        ? 'flex justify-center'
                                        : 'bg-black/[0.04] dark:bg-zinc-950/75 flex justify-center'
                                      : isAnonSpace
                                        ? ''
                                        : 'bg-zinc-950/5 dark:bg-zinc-950'
                                  }`}
                                >
                                  {isBroken ? (
                                    <div className="w-full h-52 flex flex-col items-center justify-center gap-1.5 text-zinc-400 bg-zinc-900/10">
                                      <ImageIcon className="w-6 h-6" aria-hidden="true" />
                                      <span className="text-xs">Image unavailable</span>
                                    </div>
                                  ) : (
                                    <>
                                      <img
                                        src={img.url}
                                        alt={post.caption || 'Uploaded picture'}
                                        referrerPolicy="no-referrer"
                                        loading="lazy"
                                        onLoad={(e) => {
                                          const target = e.currentTarget;
                                          const nextOrientation: 'portrait' | 'landscape' =
                                            target.naturalHeight > target.naturalWidth
                                              ? 'portrait'
                                              : 'landscape';
                                          setImageOrientations((prev) =>
                                            prev[imgKey] === nextOrientation
                                              ? prev
                                              : { ...prev, [imgKey]: nextOrientation },
                                          );
                                        }}
                                        onError={() =>
                                          setBrokenImages((prev) => ({
                                            ...prev,
                                            [imgKey]: true,
                                          }))
                                        }
                                        className={
                                          orientation === 'portrait'
                                            ? 'max-h-[680px] w-auto max-w-full object-contain mx-auto'
                                            : 'w-full h-auto max-h-[620px] object-contain mx-auto'
                                        }
                                      />
                                      <button
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleCopyFeedPicture(img.url, img.name);
                                        }}
                                        title="Copy picture for chat"
                                        aria-label="Copy picture"
                                        className="absolute top-2.5 right-2.5 z-10 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full glass-icon-overlay text-[11px] font-semibold cursor-pointer"
                                      >
                                        {copiedPictureUrl === img.url ? (
                                          <>
                                            <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                                            <span>Copied</span>
                                          </>
                                        ) : (
                                          <>
                                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                                            <span>Copy</span>
                                          </>
                                        )}
                                      </button>
                                    </>
                                  )}
                                </div>
                              );
                            }

                            const renderTile = (
                              img: (typeof visibleImages)[number],
                              idx: number,
                              tileClass: string,
                              showMore = false,
                            ) => {
                              const imgKey = `${post.id}-${img.url}-${idx}`;
                              const isBroken = brokenImages[imgKey];
                              return (
                                <div
                                  key={imgKey}
                                  role="button"
                                  tabIndex={0}
                                  onClick={() =>
                                    setLightbox({
                                      images: images.map((item) => ({
                                        url: item.url,
                                        alt: post.caption || 'Feed picture',
                                      })),
                                      index: idx,
                                    })
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      setLightbox({
                                        images: images.map((item) => ({
                                          url: item.url,
                                          alt: post.caption || 'Feed picture',
                                        })),
                                        index: idx,
                                      });
                                    }
                                  }}
                                  className={`relative overflow-hidden bg-zinc-900/10 cursor-zoom-in group ${tileClass}`}
                                >
                                  {isBroken ? (
                                    <div className="w-full h-full min-h-[120px] flex flex-col items-center justify-center gap-1 text-zinc-400">
                                      <ImageIcon className="w-5 h-5" aria-hidden="true" />
                                    </div>
                                  ) : (
                                    <>
                                      <img
                                        src={img.url}
                                        alt={post.caption || `Uploaded picture ${idx + 1}`}
                                        referrerPolicy="no-referrer"
                                        loading="lazy"
                                        onError={() =>
                                          setBrokenImages((prev) => ({
                                            ...prev,
                                            [imgKey]: true,
                                          }))
                                        }
                                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                                      />
                                      {!showMore && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleCopyFeedPicture(img.url, img.name);
                                          }}
                                          title="Copy picture for chat"
                                          aria-label="Copy picture"
                                          className="absolute top-2 right-2 z-10 inline-flex items-center gap-1 px-2 py-1 rounded-full glass-icon-overlay text-[11px] font-semibold sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                                        >
                                          {copiedPictureUrl === img.url ? (
                                            <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                                          ) : (
                                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                                          )}
                                        </button>
                                      )}
                                    </>
                                  )}
                                  {showMore && (
                                    <div className="absolute inset-0 bg-black/55 flex flex-col items-center justify-center text-white">
                                      <span className="text-2xl sm:text-3xl font-bold tracking-tight tabular-nums">
                                        +{extraCount}
                                      </span>
                                      <span className="text-xs font-medium text-white/90 mt-0.5">
                                        View all {images.length}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              );
                            };

                            if (visibleImages.length === 2) {
                              return (
                                <div className={`grid grid-cols-2 gap-1 border-y ${borderToken}`}>
                                  {visibleImages.map((img, idx) =>
                                    renderTile(img, idx, 'aspect-[4/5]'),
                                  )}
                                </div>
                              );
                            }

                            if (visibleImages.length === 3) {
                              return (
                                <div
                                  className={`grid grid-cols-2 grid-rows-2 gap-1 border-y h-[340px] sm:h-[400px] ${borderToken}`}
                                >
                                  {renderTile(visibleImages[0], 0, 'row-span-2 h-full')}
                                  {renderTile(visibleImages[1], 1, 'h-full')}
                                  {renderTile(visibleImages[2], 2, 'h-full')}
                                </div>
                              );
                            }

                            if (visibleImages.length === 4) {
                              return (
                                <div className={`grid grid-cols-2 gap-1 border-y ${borderToken}`}>
                                  {visibleImages.map((img, idx) =>
                                    renderTile(img, idx, 'aspect-[4/3]'),
                                  )}
                                </div>
                              );
                            }

                            return (
                              <div className={`space-y-1 border-y ${borderToken}`}>
                                <div className="grid grid-cols-2 gap-1">
                                  {renderTile(visibleImages[0], 0, 'aspect-[4/3]')}
                                  {renderTile(visibleImages[1], 1, 'aspect-[4/3]')}
                                </div>
                                <div className="grid grid-cols-3 gap-1">
                                  {renderTile(visibleImages[2], 2, 'aspect-square')}
                                  {renderTile(visibleImages[3], 3, 'aspect-square')}
                                  {renderTile(
                                    visibleImages[4],
                                    4,
                                    'aspect-square',
                                    extraCount > 0,
                                  )}
                                </div>
                              </div>
                            );
                          })()}

                          {/* Videos */}
                          {videos.length > 0 && (
                            <div className="space-y-1.5 border-y border-zinc-800 bg-zinc-950">
                              {videos.map((vid, idx) => (
                                <AutoPlayVideo
                                  key={`${post.id}-vid-${idx}`}
                                  src={vid.url}
                                  className="w-full max-h-[540px] bg-zinc-950"
                                />
                              ))}
                            </div>
                          )}

                          {/* Documents */}
                          {documents.length > 0 && (
                            <div className="px-4 pt-3 space-y-2">
                              {documents.map((doc, idx) => {
                                const meta = getDocumentMeta(doc.name, doc.ext);
                                return (
                                  <div
                                    key={`${post.id}-doc-${idx}`}
                                    className={`flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border ${
                                      isAnonSpace
                                        ? 'border-[#2C233F] bg-[#0E0B16]'
                                        : 'border-[#E4E6EB] dark:border-zinc-800 bg-[#F7F8FA] dark:bg-zinc-950'
                                    }`}
                                  >
                                    <div className="flex items-center gap-3 min-w-0 flex-1">
                                      <span
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-mono font-semibold shrink-0 ${meta.badgeBg} ${meta.badgeText}`}
                                      >
                                        <DocumentKindIcon kind={meta.kind} />
                                        <span>{meta.label}</span>
                                      </span>
                                      <div className="min-w-0">
                                        <p className="text-sm font-semibold truncate dark:text-white">{doc.name}</p>
                                        {doc.sizeBytes ? (
                                          <p className="text-xs font-mono opacity-80 dark:text-zinc-200 tabular-nums">
                                            {formatBytes(doc.sizeBytes)}
                                          </p>
                                        ) : null}
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <a
                                        href={doc.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-semibold text-[#050505] dark:text-white bg-white dark:bg-zinc-800 border border-[#CED0D4] dark:border-zinc-700 hover:bg-[#F2F3F5] dark:hover:bg-zinc-700 rounded-lg transition-colors whitespace-nowrap"
                                      >
                                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                                        <span>Open</span>
                                      </a>
                                      <a
                                        href={doc.url}
                                        download={doc.name}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-semibold text-white bg-[#1877F2] hover:bg-[#166FE5] rounded-lg transition-colors whitespace-nowrap"
                                      >
                                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                                        <span>Download</span>
                                      </a>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {/* Reactions Summary + 3-Button Action Bar + Pill Comments */}
                          {(() => {
                            const postReactions = reactionsByPostId[post.id] ?? [];
                            const postComments = commentsByPostId[post.id] ?? [];
                            const myReaction =
                              postReactions.find((r) => r.user_id === user.id) ?? null;
                            const isCommentsOpen =
                              openCommentsByPost[post.id] ??
                              (selectedPostId === post.id && postComments.length > 0);
                            const groupedCounts = REACTION_OPTIONS.map((opt) => ({
                              ...opt,
                              count: postReactions.filter((r) => r.reaction === opt.id).length,
                            }))
                              .filter((g) => g.count > 0)
                              .sort((a, b) => b.count - a.count);
                            const activeOption = myReaction
                              ? REACTION_OPTIONS.find((o) => o.id === myReaction.reaction)
                              : null;
                            const topIcons = groupedCounts.slice(0, 3);
                            const commentAnonChecked =
                              commentAnonByPost[post.id] !== undefined
                                ? commentAnonByPost[post.id]
                                : isAnonSpace;

                            const resolveReactorDisplay = (r: FeedReactionRecord) =>
                              r.user_id === user.id
                                ? displayName
                                : membersMap?.[r.user_id]?.display_name ||
                                  r.user_name ||
                                  'ONEWALL Member';
                            const reactionSummaryText = (() => {
                              if (postReactions.length === 0) return '';
                              if (myReaction) {
                                if (postReactions.length === 1) return 'You';
                                const other = postReactions.find((r) => r.user_id !== user.id);
                                if (postReactions.length === 2 && other) {
                                  return `You and ${resolveReactorDisplay(other)}`;
                                }
                                return `You and ${postReactions.length - 1} others`;
                              }
                              if (postReactions.length === 1) {
                                return resolveReactorDisplay(postReactions[0]);
                              }
                              if (postReactions.length === 2) {
                                return `${resolveReactorDisplay(postReactions[0])} and ${resolveReactorDisplay(postReactions[1])}`;
                              }
                              return `${resolveReactorDisplay(postReactions[0])} and ${postReactions.length - 1} others`;
                            })();

                            return (
                              <div className="px-4 pb-3 pt-1.5">
                                {/* Instagram × Facebook Hybrid Action Bar (React · Comment · Share Left · Bookmark Right) */}
                                <div
                                  className={`relative flex items-center justify-between gap-2 py-1 border-t ${
                                    isAnonSpace ? 'border-[#2C233F]' : 'border-black/[0.06] dark:border-white/[0.08]'
                                  }`}
                                >
                                  <div className="flex items-center gap-1 sm:gap-2">
                                    <div
                                      data-reaction-picker-root
                                      className="relative"
                                      onMouseEnter={() => {
                                        if (reactionHoverTimerRef.current) {
                                          window.clearTimeout(reactionHoverTimerRef.current);
                                          reactionHoverTimerRef.current = null;
                                        }
                                        setOpenPickerPostId(post.id);
                                      }}
                                      onMouseLeave={() => {
                                        if (reactionHoverTimerRef.current) {
                                          window.clearTimeout(reactionHoverTimerRef.current);
                                        }
                                        reactionHoverTimerRef.current = window.setTimeout(() => {
                                          setOpenPickerPostId((prev) =>
                                            prev === post.id ? null : prev,
                                          );
                                          reactionHoverTimerRef.current = null;
                                        }, 180);
                                      }}
                                    >
                                      <button
                                        type="button"
                                        disabled={busyReactionPostId === post.id}
                                        onClick={() => {
                                          if (myReaction) {
                                            void handleReact(post, myReaction.reaction, myReaction);
                                          } else {
                                            void handleReact(post, 'love', null);
                                          }
                                        }}
                                        aria-expanded={openPickerPostId === post.id}
                                        aria-label="React to post"
                                        className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 min-h-[40px] text-[14px] font-semibold rounded-xl transition-colors cursor-pointer ${
                                          isAnonSpace
                                            ? activeOption
                                              ? 'text-[#F6DF8D] hover:bg-[#1E182D]'
                                              : 'text-zinc-100 hover:bg-[#1E182D]'
                                            : activeOption
                                              ? 'text-[#881337] dark:text-rose-400 hover:bg-rose-500/10'
                                              : 'text-[#1C1014] dark:text-zinc-100 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                                        }`}
                                      >
                                        {activeOption ? (
                                          <>
                                            <span className="text-lg leading-none animate-ig-heart-pop">
                                              {activeOption.symbol}
                                            </span>
                                            <span>{activeOption.label}</span>
                                          </>
                                        ) : (
                                          <>
                                            <Heart className="w-[21px] h-[21px]" strokeWidth={1.9} aria-hidden="true" />
                                            <span className="hidden min-[380px]:inline">Like</span>
                                          </>
                                        )}
                                      </button>

                                      <AnimatePresence>
                                        {openPickerPostId === post.id && (
                                          <motion.div
                                            initial={{ opacity: 0, y: 6, scale: 0.94 }}
                                            animate={{ opacity: 1, y: 0, scale: 1 }}
                                            exit={{ opacity: 0, y: 6, scale: 0.94 }}
                                            transition={{ duration: 0.14 }}
                                            className="absolute left-0 bottom-full pb-2 z-30"
                                          >
                                            <div className="max-w-[calc(100vw-3rem)] overflow-x-auto flex items-center gap-1 px-2 py-1.5 glass-modal rounded-full">
                                              {REACTION_OPTIONS.map((opt) => (
                                                <button
                                                  key={opt.id}
                                                  type="button"
                                                  title={opt.label}
                                                  aria-label={`React ${opt.label}`}
                                                  onClick={() =>
                                                    void handleReact(post, opt.id, myReaction)
                                                  }
                                                  className={`w-9 h-9 rounded-full flex items-center justify-center text-xl hover:bg-black/5 dark:hover:bg-white/10 transition-transform hover:scale-125 cursor-pointer ${
                                                    myReaction?.reaction === opt.id
                                                      ? 'bg-[#881337]/12 dark:bg-rose-500/20'
                                                      : ''
                                                  }`}
                                                >
                                                  {opt.symbol}
                                                </button>
                                              ))}
                                            </div>
                                          </motion.div>
                                        )}
                                      </AnimatePresence>
                                    </div>

                                    <button
                                      type="button"
                                      onClick={() =>
                                        setOpenCommentsByPost((prev) => ({
                                          ...prev,
                                          [post.id]: !isCommentsOpen,
                                        }))
                                      }
                                      className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 min-h-[40px] text-[14px] font-semibold whitespace-nowrap rounded-xl transition-colors cursor-pointer ${
                                        isAnonSpace
                                          ? 'text-zinc-100 hover:bg-[#1E182D]'
                                          : 'text-[#1C1014] dark:text-zinc-100 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                                      }`}
                                    >
                                      <MessageCircle className="w-[20px] h-[20px] shrink-0" strokeWidth={1.9} aria-hidden="true" />
                                      <span className="hidden min-[380px]:inline">Comment</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => openShareDialog(post)}
                                      className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 min-h-[40px] text-[14px] font-semibold whitespace-nowrap rounded-xl transition-colors cursor-pointer ${
                                        isAnonSpace
                                          ? 'text-zinc-100 hover:bg-[#1E182D]'
                                          : 'text-[#1C1014] dark:text-zinc-100 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                                      }`}
                                    >
                                      {copiedPostId === post.id ? (
                                        <>
                                          <Check className="w-[19px] h-[19px] shrink-0 text-emerald-500" aria-hidden="true" />
                                          <span className="text-emerald-500 hidden min-[380px]:inline">Copied</span>
                                        </>
                                      ) : (
                                        <>
                                          <Send className="w-[19px] h-[19px] shrink-0" strokeWidth={1.9} aria-hidden="true" />
                                          <span className="hidden min-[380px]:inline">Share</span>
                                        </>
                                      )}
                                    </button>
                                  </div>

                                  {canSavePosts && onToggleSave && (() => {
                                    const isAnnouncement =
                                      /announcement|notice|advisory|memo|schedule|reminder/i.test(
                                        summaryPreview,
                                      );
                                    const saveType = isAnnouncement ? 'announcement' : 'feed';
                                    const isSaved =
                                      Boolean(savedSourceIds?.has(`feed:${post.id}`)) ||
                                      Boolean(savedSourceIds?.has(`announcement:${post.id}`));
                                    const firstImg =
                                      post.media.find((m) => m.type === 'image')?.url ??
                                      repostImages[0]?.url ??
                                      '';
                                    return (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          onToggleSave({
                                            item_type: saveType,
                                            source_id: post.id,
                                            title:
                                              summaryPreview.trim().slice(0, 72) ||
                                              `${authorLabel}'s post`,
                                            excerpt:
                                              summaryPreview || `${post.media.length} attachment(s)`,
                                            author_label: authorLabel,
                                            thumbnail_url: firstImg,
                                          });
                                          showToast({
                                            type: 'success',
                                            title: isSaved ? 'Removed from Saved' : 'Saved post',
                                          });
                                        }}
                                        aria-label={isSaved ? 'Remove from Saved' : 'Save post'}
                                        title={isSaved ? 'Saved' : 'Save post'}
                                        className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                                          isAnonSpace
                                            ? isSaved
                                              ? 'text-[#F6DF8D] bg-[#2D141B]'
                                              : 'text-zinc-200 hover:bg-[#1E182D]'
                                            : isSaved
                                              ? 'text-[#881337] dark:text-rose-300 bg-[#881337]/10 dark:bg-rose-500/15'
                                              : 'text-[#1C1014] dark:text-zinc-100 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                                        }`}
                                      >
                                        <Bookmark
                                          className={`w-[20px] h-[20px] ${
                                            isSaved
                                              ? isAnonSpace
                                                ? 'fill-[#F6DF8D]'
                                                : 'fill-[#881337] dark:fill-rose-300'
                                              : ''
                                          }`}
                                          strokeWidth={1.9}
                                          aria-hidden="true"
                                        />
                                      </button>
                                    );
                                  })()}
                                </div>

                                {(postReactions.length > 0 || postComments.length > 0) && (
                                  <div
                                    className={`flex items-center justify-between gap-2 pt-1.5 pb-1 text-[13px] ${
                                      isAnonSpace ? 'text-zinc-200' : 'text-[#5C434B] dark:text-zinc-300'
                                    }`}
                                  >
                                    {postReactions.length > 0 ? (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setReactionFilterTab('all');
                                          setInspectingReactionsPostId(post.id);
                                        }}
                                        title="See who reacted to this post"
                                        aria-label={`See all ${postReactions.length} reactions: ${reactionSummaryText}`}
                                        className="flex items-center gap-1.5 min-w-0 hover:underline cursor-pointer text-left"
                                      >
                                        {topIcons.length > 0 && (
                                          <div className="flex items-center -space-x-1 shrink-0">
                                            {topIcons.map((g) => (
                                              <span
                                                key={g.id}
                                                className="w-5 h-5 rounded-full bg-white dark:bg-zinc-800 border border-white dark:border-zinc-900 flex items-center justify-center text-sm shadow-xs"
                                              >
                                                {g.symbol}
                                              </span>
                                            ))}
                                          </div>
                                        )}
                                        <span className="truncate font-medium tabular-nums">
                                          {reactionSummaryText}
                                        </span>
                                      </button>
                                    ) : (
                                      <div />
                                    )}

                                    {postComments.length > 0 && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setOpenCommentsByPost((prev) => ({
                                            ...prev,
                                            [post.id]: !isCommentsOpen,
                                          }))
                                        }
                                        className="text-[13px] font-medium hover:underline tabular-nums cursor-pointer shrink-0"
                                      >
                                        {postComments.length}{' '}
                                        {postComments.length === 1 ? 'comment' : 'comments'}
                                      </button>
                                    )}
                                  </div>
                                )}

                                {/* Pill Comments Section */}
                                <AnimatePresence>
                                  {isCommentsOpen && (
                                    <motion.div
                                      initial={{ opacity: 0, height: 0 }}
                                      animate={{ opacity: 1, height: 'auto' }}
                                      exit={{ opacity: 0, height: 0 }}
                                      className={`pt-2.5 border-t space-y-2.5 overflow-hidden ${
                                        isAnonSpace ? 'border-purple-400/20' : 'border-black/[0.08] dark:border-white/[0.10]'
                                      }`}
                                    >
                                      {(() => {
                                        const visibleComments = postComments.filter(
                                          (c) => !blockedSet.has(c.user_id) && !mutedSet.has(c.user_id),
                                        );
                                        if (visibleComments.length === 0) return null;

                                        const commentById = new Map<string, FeedCommentRecord>();
                                        for (const item of visibleComments) {
                                          commentById.set(item.id, item);
                                        }

                                        const getRootCommentId = (item: FeedCommentRecord): string => {
                                          let cur = item;
                                          const seen = new Set<string>([item.id]);
                                          while (cur.parent_id && commentById.has(cur.parent_id)) {
                                            if (seen.has(cur.parent_id)) break;
                                            seen.add(cur.parent_id);
                                            cur = commentById.get(cur.parent_id)!;
                                          }
                                          return cur.id;
                                        };

                                        const rootComments: FeedCommentRecord[] = [];
                                        const repliesByRoot: Record<string, FeedCommentRecord[]> = {};
                                        for (const item of visibleComments) {
                                          if (!item.parent_id || !commentById.has(item.parent_id)) {
                                            rootComments.push(item);
                                          } else {
                                            const rootId = getRootCommentId(item);
                                            if (!repliesByRoot[rootId]) repliesByRoot[rootId] = [];
                                            repliesByRoot[rootId].push(item);
                                          }
                                        }

                                        const openReplyComposer = (targetComment: FeedCommentRecord) => {
                                          const rootId = getRootCommentId(targetComment);
                                          const isTargetAnon =
                                            targetComment.is_anonymous ||
                                            targetComment.author_name === 'Anonymous';
                                          const targetPublic = resolvePublicAuthor(
                                            targetComment.user_id,
                                            targetComment.author_name,
                                            targetComment.author_avatar,
                                          );
                                          const targetLabel = isTargetAnon
                                            ? resolveAnonDisplayLabel(
                                                targetComment.author_name,
                                                targetComment.user_id === user.id,
                                              )
                                            : targetPublic.name;
                                          const rawHandle = !isTargetAnon
                                            ? membersMap?.[targetComment.user_id]?.username ||
                                              targetPublic.name
                                                .toLowerCase()
                                                .replace(/[^a-z0-9._-]+/g, '')
                                            : '';
                                          setReplyingToCommentIdByPost((prev) => ({
                                            ...prev,
                                            [post.id]: rootId,
                                          }));
                                          setReplyingToLabelByPost((prev) => ({
                                            ...prev,
                                            [post.id]: targetLabel,
                                          }));
                                          setExpandedReplyThreadsByComment((prev) => ({
                                            ...prev,
                                            [rootId]: true,
                                          }));
                                          if (rawHandle && targetComment.user_id !== user.id) {
                                            setReplyDraftByPost((prev) => {
                                              const current = prev[rootId] ?? '';
                                              if (!current.trim()) {
                                                return { ...prev, [rootId]: `@${rawHandle} ` };
                                              }
                                              if (current.trim().startsWith(`@${rawHandle}`)) {
                                                return prev;
                                              }
                                              return {
                                                ...prev,
                                                [rootId]: `@${rawHandle} ${current}`.trimStart(),
                                              };
                                            });
                                          }
                                          window.requestAnimationFrame(() => {
                                            replyInputRefs.current[rootId]?.focus();
                                          });
                                        };

                                        const renderCommentItem = (
                                          c: FeedCommentRecord,
                                          isReplyItem: boolean,
                                        ) => {
                                          const isCommentAnon =
                                            c.is_anonymous || c.author_name === 'Anonymous';
                                          const isOwnComment = c.user_id === user.id;
                                          const resolvedCommentAuthor = resolvePublicAuthor(
                                            c.user_id,
                                            c.author_name,
                                            c.author_avatar,
                                          );
                                          const cOwner =
                                            !isCommentAnon &&
                                            (c.author_is_owner ||
                                              Boolean(verificationMap[c.user_id]?.is_owner));
                                          const cDeveloper =
                                            !isCommentAnon &&
                                            (Boolean(verificationMap[c.user_id]?.is_developer) ||
                                              Boolean(membersMap?.[c.user_id]?.is_developer) ||
                                              developerUserIds.includes(c.user_id) ||
                                              (isOwnComment && isDeveloper));
                                          const cVerified =
                                            !isCommentAnon &&
                                            (c.author_is_verified ||
                                              Boolean(verificationMap[c.user_id]?.is_verified));

                                          const commentAuthorDisplay = isCommentAnon
                                            ? resolveAnonDisplayLabel(c.author_name, isOwnComment)
                                            : resolvedCommentAuthor.name;

                                          return (
                                            <div className="flex items-start gap-2">
                                              {isCommentAnon ? (
                                                <AnonymousPixelAvatar
                                                  seedId={c.user_id || c.id}
                                                  alt={commentAuthorDisplay}
                                                  className={`${
                                                    isReplyItem ? 'w-7 h-7' : 'w-8 h-8'
                                                  } rounded-full border border-[#F6DF8D]/30 bg-[#1A102B] mt-0.5`}
                                                />
                                              ) : (
                                                <button
                                                  type="button"
                                                  onClick={() => onOpenProfile(c.user_id)}
                                                  className="shrink-0 mt-0.5 cursor-pointer"
                                                >
                                                  <AvatarBadge
                                                    avatarUrl={resolvedCommentAuthor.avatar}
                                                    name={commentAuthorDisplay}
                                                    size="xs"
                                                  />
                                                </button>
                                              )}

                                              <div className="flex-1 min-w-0">
                                                <div
                                                  className={`inline-block max-w-full rounded-2xl px-3.5 py-2 ${
                                                    isAnonSpace
                                                      ? 'bg-[#0E0B16]/80 border border-[#2C233F]/70'
                                                      : 'glass-subtle'
                                                  }`}
                                                >
                                                  <div className="flex items-center gap-1.5 flex-wrap">
                                                    {isCommentAnon ? (
                                                      <span className="text-[14px] font-semibold">
                                                        {commentAuthorDisplay}
                                                      </span>
                                                    ) : (
                                                      <button
                                                        type="button"
                                                        onClick={() => onOpenProfile(c.user_id)}
                                                        className="text-[14px] font-semibold hover:underline cursor-pointer"
                                                      >
                                                        {commentAuthorDisplay}
                                                      </button>
                                                    )}
                                                    {!isCommentAnon && (
                                                      <UserBadges
                                                        isOwner={cOwner}
                                                        isDeveloper={cDeveloper}
                                                        isVerified={cVerified}
                                                        compact
                                                      />
                                                    )}
                                                    {isCommentAnon && isOwner && (
                                                      <button
                                                        type="button"
                                                        onClick={() => onOpenProfile(c.user_id)}
                                                        className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-100 text-[11px] font-mono font-semibold text-amber-950 cursor-pointer"
                                                      >
                                                        Admin:{' '}
                                                        {membersMap?.[c.user_id]?.display_name ||
                                                          `User ${c.user_id.slice(0, 8)}`}
                                                      </button>
                                                    )}
                                                  </div>
                                                  <ExpandableText
                                                    text={c.body}
                                                    maxChars={220}
                                                    maxLines={4}
                                                    darkSurface={isAnonSpace}
                                                    membersMap={membersMap}
                                                    onOpenProfile={onOpenProfile}
                                                    onHashtagClick={(tag) => {
                                                      onSearchChange(tag);
                                                      feedScrollRef.current?.scrollTo({
                                                        top: 0,
                                                        behavior: 'smooth',
                                                      });
                                                    }}
                                                    className="text-[15px] leading-[1.42] mt-0.5"
                                                  />
                                                </div>

                                                <div
                                                  className={`flex items-center gap-3.5 px-2.5 mt-1 text-[13px] ${
                                                    isAnonSpace
                                                      ? 'text-zinc-200'
                                                      : 'text-[#65676B] dark:text-zinc-300'
                                                  }`}
                                                >
                                                  <span>
                                                    {formatRelativeOrClock(c.created_at)}
                                                  </span>
                                                  <button
                                                    type="button"
                                                    onClick={() => openReplyComposer(c)}
                                                    className="font-semibold hover:underline cursor-pointer"
                                                  >
                                                    Reply
                                                  </button>
                                                  {!isOwnComment && (
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        setReportTarget({
                                                          targetType: 'comment',
                                                          targetId: c.id,
                                                          targetAuthorId: c.user_id,
                                                          targetAuthorName: commentAuthorDisplay,
                                                          targetExcerpt: c.body,
                                                        })
                                                      }
                                                      className="font-semibold hover:text-amber-500 cursor-pointer"
                                                    >
                                                      Report
                                                    </button>
                                                  )}
                                                  {(isOwnComment || isOwner) && (
                                                    <button
                                                      type="button"
                                                      disabled={deletingCommentId === c.id}
                                                      onClick={() => void handleDeleteComment(c)}
                                                      className="font-semibold hover:text-red-500 cursor-pointer"
                                                    >
                                                      Delete
                                                    </button>
                                                  )}
                                                </div>
                                              </div>
                                            </div>
                                          );
                                        };

                                        return (
                                          <div className="space-y-3 max-h-[480px] overflow-y-auto pr-1">
                                            {rootComments.map((rootComment) => {
                                              const replies = repliesByRoot[rootComment.id] ?? [];
                                              const isThreadExpanded =
                                                replies.length <= 2 ||
                                                Boolean(expandedReplyThreadsByComment[rootComment.id]);
                                              const isReplyingHere =
                                                replyingToCommentIdByPost[post.id] === rootComment.id;
                                              const replyAnonChecked =
                                                replyAnonByPost[rootComment.id] !== undefined
                                                  ? replyAnonByPost[rootComment.id]
                                                  : isAnonSpace;

                                              return (
                                                <div key={rootComment.id} className="space-y-1.5">
                                                  {renderCommentItem(rootComment, false)}

                                                  {replies.length > 0 && (
                                                    <div
                                                      className={`ml-9 pl-3 border-l-2 space-y-2 mt-1.5 ${
                                                        isAnonSpace
                                                          ? 'border-[#2C233F]'
                                                          : 'border-[#E4E6EB] dark:border-zinc-700/80'
                                                      }`}
                                                    >
                                                      {!isThreadExpanded ? (
                                                        <>
                                                          <button
                                                            type="button"
                                                            onClick={() =>
                                                              setExpandedReplyThreadsByComment((prev) => ({
                                                                ...prev,
                                                                [rootComment.id]: true,
                                                              }))
                                                            }
                                                            className={`text-[13px] font-semibold hover:underline cursor-pointer ${
                                                              isAnonSpace
                                                                ? 'text-[#F6DF8D]'
                                                                : 'text-[#65676B] dark:text-zinc-200'
                                                            }`}
                                                          >
                                                            View {replies.length} replies
                                                          </button>
                                                          <div key={replies[replies.length - 1].id}>
                                                            {renderCommentItem(
                                                              replies[replies.length - 1],
                                                              true,
                                                            )}
                                                          </div>
                                                        </>
                                                      ) : (
                                                        <>
                                                          {replies.length > 2 && (
                                                            <button
                                                              type="button"
                                                              onClick={() =>
                                                                setExpandedReplyThreadsByComment((prev) => ({
                                                                  ...prev,
                                                                  [rootComment.id]: false,
                                                                }))
                                                              }
                                                              className={`text-[13px] font-semibold hover:underline cursor-pointer ${
                                                                isAnonSpace
                                                                  ? 'text-zinc-300'
                                                                  : 'text-[#65676B] dark:text-zinc-300'
                                                              }`}
                                                            >
                                                              Hide replies
                                                            </button>
                                                          )}
                                                          {replies.map((reply) => (
                                                            <div key={reply.id}>
                                                              {renderCommentItem(reply, true)}
                                                            </div>
                                                          ))}
                                                        </>
                                                      )}
                                                    </div>
                                                  )}

                                                  {isReplyingHere && (
                                                    <div className="ml-9 pl-3 border-l-2 border-[#1877F2]/50 space-y-1.5 pt-1">
                                                      <div className="flex items-center justify-between gap-2 text-[13px] px-1">
                                                        <span
                                                          className={
                                                            isAnonSpace
                                                              ? 'text-zinc-300'
                                                              : 'text-[#65676B] dark:text-zinc-300'
                                                          }
                                                        >
                                                          Replying to{' '}
                                                          <strong className="font-semibold">
                                                            {replyingToLabelByPost[post.id] || 'comment'}
                                                          </strong>
                                                        </span>
                                                        <button
                                                          type="button"
                                                          onClick={() => {
                                                            setReplyingToCommentIdByPost((prev) => ({
                                                              ...prev,
                                                              [post.id]: null,
                                                            }));
                                                            setActiveReplyMentionCommentId(null);
                                                          }}
                                                          className="text-[13px] font-semibold text-[#65676B] dark:text-zinc-300 hover:underline cursor-pointer"
                                                        >
                                                          Cancel
                                                        </button>
                                                      </div>

                                                      <div className="flex items-center gap-2">
                                                        {replyAnonChecked ? (
                                                          <AnonymousPixelAvatar
                                                            seedId={user.id}
                                                            alt={anonNickname || 'Anonymous'}
                                                            className="w-7 h-7 rounded-full border border-[#F6DF8D]/30 bg-[#1A102B]"
                                                          />
                                                        ) : (
                                                          <AvatarBadge
                                                            avatarUrl={avatarUrl}
                                                            name={displayName}
                                                            size="xs"
                                                          />
                                                        )}
                                                        <div
                                                          className={`flex-1 flex items-center gap-1.5 rounded-full px-3 py-1 ${
                                                            isAnonSpace
                                                              ? 'bg-[#0E0B16]/80 border border-[#2C233F]'
                                                              : 'glass-input'
                                                          }`}
                                                        >
                                                          <input
                                                            ref={(el) => {
                                                              replyInputRefs.current[rootComment.id] = el;
                                                            }}
                                                            type="text"
                                                            value={replyDraftByPost[rootComment.id] ?? ''}
                                                            onFocus={() =>
                                                              setActiveReplyMentionCommentId(rootComment.id)
                                                            }
                                                            onChange={(e) => {
                                                              setActiveReplyMentionCommentId(rootComment.id);
                                                              const val = e.target.value;
                                                              setReplyDraftByPost((prev) => ({
                                                                ...prev,
                                                                [rootComment.id]: val,
                                                              }));
                                                            }}
                                                            onKeyDown={(e) => {
                                                              if (e.key === 'Enter') {
                                                                e.preventDefault();
                                                                void handleSubmitComment(post, rootComment.id);
                                                              } else if (e.key === 'Escape') {
                                                                setReplyingToCommentIdByPost((prev) => ({
                                                                  ...prev,
                                                                  [post.id]: null,
                                                                }));
                                                                setActiveReplyMentionCommentId(null);
                                                              }
                                                            }}
                                                            placeholder={
                                                              replyAnonChecked
                                                                ? 'Reply anonymously...'
                                                                : 'Write a reply...'
                                                            }
                                                            className={`flex-1 min-h-[36px] text-[15px] bg-transparent focus:outline-none ${
                                                              isAnonSpace
                                                                ? 'text-white placeholder:text-zinc-300'
                                                                : 'text-[#050505] dark:text-white placeholder:text-[#65676B] dark:placeholder:text-zinc-300'
                                                            }`}
                                                          />
                                                          <button
                                                            type="button"
                                                            disabled={!canPostAnonymously}
                                                            onClick={() => {
                                                              if (!canPostAnonymously) return;
                                                              const nextAnon = !replyAnonChecked;
                                                              if (nextAnon) {
                                                                ensureAnonNicknameThen(() => {
                                                                  setReplyAnonByPost((prev) => ({
                                                                    ...prev,
                                                                    [rootComment.id]: true,
                                                                  }));
                                                                });
                                                              } else {
                                                                setReplyAnonByPost((prev) => ({
                                                                  ...prev,
                                                                  [rootComment.id]: false,
                                                                }));
                                                              }
                                                            }}
                                                            title={
                                                              canPostAnonymously
                                                                ? 'Toggle anonymous reply'
                                                                : 'Anonymous comments disabled by Admin'
                                                            }
                                                            className={`p-1.5 rounded-full transition-colors cursor-pointer disabled:opacity-40 ${
                                                              replyAnonChecked && canPostAnonymously
                                                                ? 'bg-[#2D141B] text-[#F6DF8D]'
                                                                : 'text-[#65676B] dark:text-zinc-200 hover:bg-[#E4E6EB] dark:hover:bg-zinc-700'
                                                            }`}
                                                          >
                                                            <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                                                          </button>
                                                          <button
                                                            type="button"
                                                            disabled={
                                                              sendingCommentPostId === post.id ||
                                                              !(replyDraftByPost[rootComment.id] ?? '').trim()
                                                            }
                                                            onClick={() =>
                                                              void handleSubmitComment(post, rootComment.id)
                                                            }
                                                            aria-label="Send reply"
                                                            className={`p-1.5 rounded-full disabled:opacity-40 cursor-pointer ${
                                                              isAnonSpace
                                                                ? 'text-[#F6DF8D] hover:bg-[#2D141B]'
                                                                : 'text-[#1877F2] hover:bg-[#E7F3FF] dark:hover:bg-sky-950/60'
                                                            }`}
                                                          >
                                                            {sendingCommentPostId === post.id ? (
                                                              <Loader2
                                                                className="w-4 h-4 animate-spin"
                                                                aria-hidden="true"
                                                              />
                                                            ) : (
                                                              <Send className="w-4 h-4" aria-hidden="true" />
                                                            )}
                                                          </button>
                                                        </div>
                                                      </div>

                                                      {activeReplyMentionCommentId === rootComment.id &&
                                                        (() => {
                                                          const rText =
                                                            replyDraftByPost[rootComment.id] ?? '';
                                                          const rMention = findMentionQuery(
                                                            rText,
                                                            rText.length,
                                                          );
                                                          if (!rMention) return null;
                                                          return (
                                                            <MentionSuggestionsPopover
                                                              query={rMention.query}
                                                              membersMap={membersMap}
                                                              excludeUserId={user.id}
                                                              darkSurface={isAnonSpace}
                                                              onSelect={(_, handle) => {
                                                                const res = insertMentionToken(
                                                                  rText,
                                                                  rMention,
                                                                  handle,
                                                                );
                                                                setReplyDraftByPost((prev) => ({
                                                                  ...prev,
                                                                  [rootComment.id]: res.nextText,
                                                                }));
                                                                setActiveReplyMentionCommentId(null);
                                                                window.requestAnimationFrame(() => {
                                                                  replyInputRefs.current[rootComment.id]?.focus();
                                                                });
                                                              }}
                                                            />
                                                          );
                                                        })()}
                                                    </div>
                                                  )}
                                                </div>
                                              );
                                            })}
                                          </div>
                                        );
                                      })()}

                                      <div className="space-y-1 pt-1">
                                        <div className="flex items-center gap-2">
                                          {commentAnonChecked ? (
                                            <AnonymousPixelAvatar
                                              seedId={user.id}
                                              alt={anonNickname || 'Anonymous'}
                                              className="w-7 h-7 rounded-full border border-[#F6DF8D]/30 bg-[#1A102B]"
                                            />
                                          ) : (
                                            <AvatarBadge
                                              avatarUrl={avatarUrl}
                                              name={displayName}
                                              size="xs"
                                            />
                                          )}
                                          <div
                                            className={`flex-1 flex items-center gap-1.5 rounded-full px-3 py-1 ${
                                              isAnonSpace
                                                ? 'bg-[#0E0B16]/80 border border-[#2C233F]'
                                                : 'glass-input'
                                            }`}
                                          >
                                            <input
                                              type="text"
                                              value={commentDraftByPost[post.id] ?? ''}
                                              onFocus={() => setActiveCommentMentionPostId(post.id)}
                                              onChange={(e) => {
                                                setActiveCommentMentionPostId(post.id);
                                                setCommentDraftByPost((prev) => ({
                                                  ...prev,
                                                  [post.id]: e.target.value,
                                                }));
                                              }}
                                              onKeyDown={(e) => {
                                                if (e.key === 'Enter') {
                                                  e.preventDefault();
                                                  void handleSubmitComment(post);
                                                }
                                              }}
                                              placeholder={
                                                commentAnonChecked
                                                  ? 'Comment anonymously...'
                                                  : 'Write a comment or @mention...'
                                              }
                                              className={`flex-1 min-h-[36px] text-[15px] bg-transparent focus:outline-none ${
                                                isAnonSpace
                                                  ? 'text-white placeholder:text-zinc-300'
                                                  : 'text-[#050505] dark:text-white placeholder:text-[#65676B] dark:placeholder:text-zinc-300'
                                              }`}
                                            />
                                            <button
                                              type="button"
                                              disabled={!canPostAnonymously}
                                              onClick={() => {
                                                if (!canPostAnonymously) return;
                                                const nextAnon = !commentAnonChecked;
                                                if (nextAnon) {
                                                  ensureAnonNicknameThen(() => {
                                                    setCommentAnonByPost((prev) => ({
                                                      ...prev,
                                                      [post.id]: true,
                                                    }));
                                                  });
                                                } else {
                                                  setCommentAnonByPost((prev) => ({
                                                    ...prev,
                                                    [post.id]: false,
                                                  }));
                                                }
                                              }}
                                              title={
                                                canPostAnonymously
                                                  ? 'Toggle anonymous comment'
                                                  : 'Anonymous comments disabled by Admin'
                                              }
                                              className={`p-1.5 rounded-full transition-colors cursor-pointer disabled:opacity-40 ${
                                                commentAnonChecked && canPostAnonymously
                                                  ? 'bg-[#2D141B] text-[#F6DF8D]'
                                                  : 'text-[#65676B] dark:text-zinc-200 hover:bg-[#E4E6EB] dark:hover:bg-zinc-700'
                                              }`}
                                            >
                                              <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                                            </button>
                                            <button
                                              type="button"
                                              disabled={
                                                sendingCommentPostId === post.id ||
                                                !(commentDraftByPost[post.id] ?? '').trim()
                                              }
                                              onClick={() => void handleSubmitComment(post)}
                                              aria-label="Send comment"
                                              className={`p-1.5 rounded-full disabled:opacity-40 cursor-pointer ${
                                                isAnonSpace
                                                  ? 'text-[#F6DF8D] hover:bg-[#2D141B]'
                                                  : 'text-[#1877F2] hover:bg-[#E7F3FF] dark:hover:bg-sky-950/60'
                                              }`}
                                            >
                                              {sendingCommentPostId === post.id ? (
                                                <Loader2
                                                  className="w-4 h-4 animate-spin"
                                                  aria-hidden="true"
                                                />
                                              ) : (
                                                <Send className="w-4 h-4" aria-hidden="true" />
                                              )}
                                            </button>
                                          </div>
                                        </div>

                                        {activeCommentMentionPostId === post.id &&
                                          (() => {
                                            const cText = commentDraftByPost[post.id] ?? '';
                                            const cMention = findMentionQuery(cText, cText.length);
                                            if (!cMention) return null;
                                            return (
                                              <MentionSuggestionsPopover
                                                query={cMention.query}
                                                membersMap={membersMap}
                                                excludeUserId={user.id}
                                                darkSurface={isAnonSpace}
                                                onSelect={(_, handle) => {
                                                  const res = insertMentionToken(
                                                    cText,
                                                    cMention,
                                                    handle,
                                                  );
                                                  setCommentDraftByPost((prev) => ({
                                                    ...prev,
                                                    [post.id]: res.nextText,
                                                  }));
                                                  setActiveCommentMentionPostId(null);
                                                }}
                                              />
                                            );
                                          })()}
                                      </div>
                                    </motion.div>
                                  )}
                                </AnimatePresence>
                              </div>
                            );
                          })()}
                        </motion.article>
                      );
                      return showInlineAdAfterPost
                        ? [
                            postCardNode,
                            <AdSenseUnit
                              key="feed-inline-adsense-unit-2"
                              adClient="ca-pub-3254626386978617"
                              adSlot="9739135393"
                              isDarkSurface={isAnonSpace}
                            />,
                          ]
                        : [postCardNode];
                    })}
                  </AnimatePresence>

                  {/* Infinite Scroll Sentinel + Load More Button */}
                  {hasMorePosts && (
                    <div ref={loadMoreSentinelRef} className="pt-2 flex justify-center">
                      <button
                        type="button"
                        onClick={() =>
                          setVisibleCount((prev) => Math.min(filteredPosts.length, prev + 10))
                        }
                        className={`px-5 py-2.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                          isAnonSpace
                            ? 'bg-[#161221]/85 backdrop-blur-xl border border-[#2C233F] text-[#F6DF8D] hover:bg-[#1E182D]'
                            : 'glass-surface text-[#050505] dark:text-zinc-100 hover:bg-white/95 dark:hover:bg-zinc-800/80'
                        }`}
                      >
                        Load more posts ({filteredPosts.length - paginatedPosts.length} remaining)
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Rail (Public Contacts vs Anonymous Space Summary) */}
          <aside className="hidden lg:flex lg:col-span-3 flex-col gap-3.5 lg:sticky lg:top-4 lg:self-start lg:max-h-[calc(100dvh-5.5rem)] lg:overflow-y-auto lg:overscroll-contain scrollbar-none">
            {isAnonSpace ? (
              <div className={`rounded-xl p-4 space-y-3 ${cardSurface}`}>
                <div className="flex items-center gap-2 text-[#F6DF8D]">
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                  <h2 className="text-sm font-bold">Anonymous Guidelines</h2>
                </div>
                <ul className="text-xs text-zinc-300 space-y-2 leading-relaxed">
                  <li>· All posts and replies here hide your display name and profile picture.</li>
                  <li>· Non-anonymous posts stay separated on the Public Feed.</li>
                  <li>· Share up to 100 photos, videos, or files anonymously anytime.</li>
                </ul>
                <button
                  type="button"
                  onClick={() => switchFeedSpace('public')}
                  className="w-full py-2 px-3 rounded-lg bg-[#2D141B] hover:bg-[#3F1B25] text-[#F6DF8D] text-xs font-bold transition-colors cursor-pointer"
                >
                  Back to Public Feed
                </button>
              </div>
            ) : (
              <div className="glass-surface rounded-2xl p-3 space-y-2">
                <div className="flex items-center justify-between px-1.5">
                  <h2 className="text-[14px] font-bold text-[#65676B] dark:text-zinc-100">Contacts</h2>
                  <span className="text-xs font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {activeContacts.length} online
                  </span>
                </div>

                {activeContacts.length === 0 ? (
                  <p className="px-1.5 py-2 text-xs text-[#65676B] dark:text-zinc-200">
                    Active members online right now will appear here for instant chat and calls.
                  </p>
                ) : (
                  <ul className="space-y-0.5 max-h-[280px] overflow-y-auto">
                    {activeContacts.map((contact) => {
                      const memberProfile: ResolvedMemberProfile =
                        membersMap?.[contact.user_id] ?? {
                          user_id: contact.user_id,
                          display_name: contact.display_name || 'Member',
                          username: '',
                          avatar_url: contact.avatar_url || '',
                          bio: '',
                          location: '',
                          cover_url: '',
                          banner_tone: 'maroon',
                          is_owner: Boolean(verificationMap[contact.user_id]?.is_owner),
                          is_developer:
                            Boolean(verificationMap[contact.user_id]?.is_developer) ||
                            developerUserIds.includes(contact.user_id),
                          is_verified: Boolean(verificationMap[contact.user_id]?.is_verified),
                          is_online: true,
                        };

                      return (
                        <li
                          key={contact.user_id}
                          className="group flex items-center justify-between gap-2 px-1.5 py-1.5 rounded-xl hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              onStartPrivateMessage
                                ? onStartPrivateMessage(contact.user_id)
                                : onOpenProfile(contact.user_id)
                            }
                            className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            <div className="relative shrink-0">
                              <AvatarBadge
                                avatarUrl={memberProfile.avatar_url || null}
                                name={memberProfile.display_name}
                                size="sm"
                              />
                              <span
                                className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-zinc-900"
                                aria-hidden="true"
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1 min-w-0">
                                <span className="text-[13px] font-semibold text-[#1C1014] dark:text-zinc-100 truncate">
                                  {memberProfile.display_name}
                                </span>
                                <UserBadges
                                  isOwner={memberProfile.is_owner}
                                  isDeveloper={
                                    Boolean(memberProfile.is_developer) ||
                                    Boolean(verificationMap[contact.user_id]?.is_developer) ||
                                    developerUserIds.includes(contact.user_id)
                                  }
                                  isVerified={memberProfile.is_verified}
                                  compact
                                />
                              </div>
                            </div>
                          </button>

                          <div className="flex items-center gap-1 opacity-85 group-hover:opacity-100 shrink-0">
                            {onStartPrivateCall && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onStartPrivateCall(memberProfile, false)}
                                  title={`Voice call ${memberProfile.display_name}`}
                                  aria-label={`Voice call ${memberProfile.display_name}`}
                                  className="w-7 h-7 rounded-lg hover:bg-black/[0.06] dark:hover:bg-white/[0.10] text-[#881337] dark:text-rose-300 flex items-center justify-center transition-colors cursor-pointer"
                                >
                                  <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onStartPrivateCall(memberProfile, true)}
                                  title={`Video call ${memberProfile.display_name}`}
                                  aria-label={`Video call ${memberProfile.display_name}`}
                                  className="w-7 h-7 rounded-lg hover:bg-black/[0.06] dark:hover:bg-white/[0.10] text-[#881337] dark:text-rose-300 flex items-center justify-center transition-colors cursor-pointer"
                                >
                                  <VideoIcon
                                    className="w-3.5 h-3.5"
                                    aria-hidden="true"
                                  />
                                </button>
                              </>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}

            {/* Latest 4 Confessions */}
            {(isOwner || featureFlags?.confessions !== false) && (
              <div className={`rounded-2xl p-4 space-y-2.5 ${cardSurface}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <EyeOff
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isAnonSpace ? 'text-[#F6DF8D]' : 'text-[#881337] dark:text-rose-300'
                      }`}
                      aria-hidden="true"
                    />
                    <h2
                      className={`text-[13px] font-bold uppercase tracking-wider truncate ${
                        isAnonSpace ? 'text-zinc-200' : 'text-[#5C434B] dark:text-zinc-300'
                      }`}
                    >
                      Latest Confessions
                    </h2>
                  </div>
                  {onOpenSection && (
                    <button
                      type="button"
                      onClick={() => onOpenSection('confessions')}
                      className={`text-xs font-semibold hover:underline cursor-pointer shrink-0 ${
                        isAnonSpace ? 'text-[#F6DF8D]' : 'text-[#881337] dark:text-rose-300'
                      }`}
                    >
                      See all
                    </button>
                  )}
                </div>

                {latestFourConfessions.length === 0 ? (
                  <div className="space-y-2">
                    <p
                      className={`text-xs leading-[1.6] ${
                        isAnonSpace ? 'text-zinc-300' : 'text-[#4A353C] dark:text-zinc-300'
                      }`}
                    >
                      No anonymous confessions yet. Be the first to share one.
                    </p>
                    {onOpenSection && (
                      <button
                        type="button"
                        onClick={() => onOpenSection('confessions')}
                        className={`w-full py-2 px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                          isAnonSpace
                            ? 'bg-[#0E0B16]/80 hover:bg-[#1E182D] border border-purple-400/20 text-[#F6DF8D]'
                            : 'glass-subtle hover:bg-white/80 dark:hover:bg-white/10 text-[#881337] dark:text-rose-300'
                        }`}
                      >
                        Post a Confession
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {latestFourConfessions.map((confession) => {
                      const preview =
                        confession.content.trim() ||
                        (confession.media.length > 0
                          ? 'Shared an image attachment'
                          : 'Anonymous confession');
                      return (
                        <button
                          key={confession.id}
                          type="button"
                          onClick={() => {
                            if (onOpenConfession) {
                              onOpenConfession(confession.id);
                            } else {
                              onOpenSection?.('confessions');
                            }
                          }}
                          className={`w-full text-left p-2.5 rounded-xl transition-colors cursor-pointer space-y-1 ${
                            isAnonSpace
                              ? 'bg-[#0E0B16]/80 hover:bg-[#1E182D] border border-purple-400/15'
                              : 'glass-subtle hover:bg-white/80 dark:hover:bg-white/10'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className={`font-bold shrink-0 ${
                                  isAnonSpace
                                    ? 'text-[#F6DF8D]'
                                    : 'text-[#881337] dark:text-rose-300'
                                }`}
                              >
                                #{confession.displayNumber}
                              </span>
                              <span
                                className={`truncate font-medium ${
                                  isAnonSpace ? 'text-zinc-300' : 'text-[#6B5058] dark:text-zinc-400'
                                }`}
                              >
                                {confession.category}
                              </span>
                              {confession.media.length > 0 && (
                                <ImageIcon
                                  className={`w-3 h-3 shrink-0 ${
                                    isAnonSpace ? 'text-zinc-400' : 'text-[#7A626A] dark:text-zinc-400'
                                  }`}
                                  aria-hidden="true"
                                />
                              )}
                            </div>
                            <span
                              className={`shrink-0 tabular-nums ${
                                isAnonSpace ? 'text-zinc-400' : 'text-[#7A626A] dark:text-zinc-400'
                              }`}
                            >
                              {formatRelativeOrClock(confession.created_at)}
                            </span>
                          </div>
                          <p
                            className={`text-xs leading-snug line-clamp-2 ${
                              isAnonSpace ? 'text-zinc-100' : 'text-[#1C1014] dark:text-zinc-200'
                            }`}
                          >
                            {preview}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Latest 4 Marketplace Posts */}
            {(isOwner || featureFlags?.marketplace !== false) && (
              <div className={`rounded-2xl p-4 space-y-2.5 ${cardSurface}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Store
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isAnonSpace ? 'text-[#F6DF8D]' : 'text-[#881337] dark:text-rose-300'
                      }`}
                      aria-hidden="true"
                    />
                    <h2
                      className={`text-[13px] font-bold uppercase tracking-wider truncate ${
                        isAnonSpace ? 'text-zinc-200' : 'text-[#5C434B] dark:text-zinc-300'
                      }`}
                    >
                      Marketplace
                    </h2>
                  </div>
                  {onOpenSection && (
                    <button
                      type="button"
                      onClick={() => onOpenSection('marketplace')}
                      className={`text-xs font-semibold hover:underline cursor-pointer shrink-0 ${
                        isAnonSpace ? 'text-[#F6DF8D]' : 'text-[#881337] dark:text-rose-300'
                      }`}
                    >
                      See all
                    </button>
                  )}
                </div>

                {latestFourMarketplace.length === 0 ? (
                  <div className="space-y-2">
                    <p
                      className={`text-xs leading-[1.6] ${
                        isAnonSpace ? 'text-zinc-300' : 'text-[#4A353C] dark:text-zinc-300'
                      }`}
                    >
                      No marketplace listings yet. Post items, books, or services for students.
                    </p>
                    {onOpenSection && (
                      <button
                        type="button"
                        onClick={() => onOpenSection('marketplace')}
                        className={`w-full py-2 px-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                          isAnonSpace
                            ? 'bg-[#0E0B16]/80 hover:bg-[#1E182D] border border-purple-400/20 text-[#F6DF8D]'
                            : 'glass-subtle hover:bg-white/80 dark:hover:bg-white/10 text-[#881337] dark:text-rose-300'
                        }`}
                      >
                        Browse Marketplace
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {latestFourMarketplace.map((item) => {
                      const thumb = item.media.find((m) => m.type === 'image' || m.type === 'video');
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            if (onOpenMarketplaceItem) {
                              onOpenMarketplaceItem(item.id);
                            } else {
                              onOpenSection?.('marketplace');
                            }
                          }}
                          className={`w-full text-left p-2 rounded-xl transition-colors cursor-pointer flex items-center gap-2.5 ${
                            isAnonSpace
                              ? 'bg-[#0E0B16]/80 hover:bg-[#1E182D] border border-purple-400/15'
                              : 'glass-subtle hover:bg-white/80 dark:hover:bg-white/10'
                          }`}
                        >
                          {thumb ? (
                            thumb.type === 'video' ? (
                              <video
                                src={thumb.url}
                                muted
                                playsInline
                                preload="metadata"
                                className="w-11 h-11 rounded-lg object-cover shrink-0 bg-black border border-black/10 dark:border-white/10"
                              />
                            ) : (
                              <img
                                src={thumb.url}
                                alt={item.title}
                                referrerPolicy="no-referrer"
                                className="w-11 h-11 rounded-lg object-cover shrink-0 border border-black/10 dark:border-white/10"
                              />
                            )
                          ) : (
                            <div
                              className={`w-11 h-11 rounded-lg flex items-center justify-center shrink-0 ${
                                isAnonSpace
                                  ? 'bg-[#2D141B] text-[#F6DF8D]'
                                  : 'bg-[#881337]/10 dark:bg-rose-500/15 text-[#881337] dark:text-rose-300'
                              }`}
                            >
                              <Store className="w-4 h-4" aria-hidden="true" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <p
                              className={`text-xs font-semibold truncate ${
                                isAnonSpace ? 'text-zinc-100' : 'text-[#1C1014] dark:text-zinc-100'
                              }`}
                            >
                              {item.title}
                            </p>
                            <div className="flex items-center gap-1.5 text-[11px]">
                              <span
                                className={`font-bold tabular-nums shrink-0 ${
                                  isAnonSpace
                                    ? 'text-[#F6DF8D]'
                                    : 'text-[#881337] dark:text-rose-300'
                                }`}
                              >
                                {formatMarketplacePrice(item.price, item.currency)}
                              </span>
                              {item.status !== 'available' && (
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wide shrink-0 ${
                                    item.status === 'sold'
                                      ? 'bg-zinc-500/20 text-zinc-500 dark:text-zinc-400'
                                      : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                  }`}
                                >
                                  {item.status}
                                </span>
                              )}
                              <span
                                className={`truncate ${
                                  isAnonSpace ? 'text-zinc-400' : 'text-[#6B5058] dark:text-zinc-400'
                                }`}
                              >
                                · {item.category}
                              </span>
                            </div>
                          </div>
                          <span
                            className={`text-[10px] shrink-0 tabular-nums self-start pt-0.5 ${
                              isAnonSpace ? 'text-zinc-400' : 'text-[#7A626A] dark:text-zinc-400'
                            }`}
                          >
                            {formatRelativeOrClock(item.created_at)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </aside>
      </div>

      {/* Facebook Create Story Modal (After picking a photo from Phone Gallery) */}
      <AnimatePresence>
        {stagedStory && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Create My Story"
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="w-full max-w-md glass-modal rounded-2xl overflow-hidden flex flex-col max-h-[92vh]"
            >
              <div className="px-4 py-3 border-b border-black/[0.06] dark:border-white/[0.08] glass-bar flex items-center justify-between">
                <h2 className="text-base font-bold text-[#050505] dark:text-white">Post to Your Story</h2>
                <button
                  type="button"
                  onClick={() => {
                    if (stagedStory.previewUrl) URL.revokeObjectURL(stagedStory.previewUrl);
                    setStagedStory(null);
                    setStoryError(null);
                  }}
                  aria-label="Discard story"
                  className="w-8 h-8 rounded-full glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 text-[#050505] dark:text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="p-4 space-y-3 overflow-y-auto">
                <div
                  className={`relative w-full aspect-[9/14] max-h-[420px] rounded-2xl overflow-hidden bg-gradient-to-b ${getStoryBgClass(
                    storyTone,
                  )} flex items-center justify-center`}
                >
                  {stagedStory.mediaType === 'video' ? (
                    <video
                      src={stagedStory.previewUrl}
                      controls
                      playsInline
                      autoPlay
                      loop
                      muted
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <img
                      src={stagedStory.previewUrl}
                      alt="Story preview"
                      className="w-full h-full object-contain"
                    />
                  )}
                  {storyCaption.trim() && (
                    <div className="absolute bottom-4 inset-x-4 px-3.5 py-2 rounded-xl bg-black/60 backdrop-blur-xs text-white text-sm font-medium text-center pointer-events-none">
                      {storyCaption}
                    </div>
                  )}
                </div>

                <input
                  type="text"
                  value={storyCaption}
                  maxLength={STORY_CAPTION_MAX}
                  onChange={(e) => setStoryCaption(e.target.value)}
                  placeholder="Add a caption to your story (optional)..."
                  className="w-full px-3.5 py-2.5 min-h-[42px] text-sm glass-input focus:border-[#1877F2] rounded-xl focus:outline-none text-[#050505] dark:text-white dark:placeholder:text-zinc-300"
                />

                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#65676B] dark:text-zinc-200">Backdrop:</span>
                  <div className="flex items-center gap-1.5">
                    {STORY_TONES.map((tone) => (
                      <button
                        key={tone.id}
                        type="button"
                        onClick={() => setStoryTone(tone.id)}
                        title={tone.label}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                          storyTone === tone.id
                            ? 'bg-[#1877F2] text-white'
                            : 'glass-subtle text-[#050505] dark:text-white hover:bg-white/80 dark:hover:bg-zinc-800/80'
                        }`}
                      >
                        {tone.label}
                      </button>
                    ))}
                  </div>
                </div>

                {storyError && (
                  <p className="text-xs text-red-700 dark:text-red-200 bg-red-500/10 backdrop-blur-md border border-red-400/25 rounded-lg px-3 py-2">
                    {storyError}
                  </p>
                )}
              </div>

              <div className="px-4 py-3 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-2 glass-bar">
                <button
                  type="button"
                  disabled={isPublishingStory}
                  onClick={() => storyFileInputRef.current?.click()}
                  className="px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-semibold text-[#050505] dark:text-white glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 cursor-pointer"
                >
                  Change Photo / Video
                </button>
                <button
                  type="button"
                  disabled={isPublishingStory}
                  onClick={() => void handlePublishStory()}
                  className="px-5 py-2 min-h-[40px] rounded-lg text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#166FE5] inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {isPublishingStory ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>
                        {storyUploadPercent !== null && stagedStory.mediaType === 'video'
                          ? `Uploading ${storyUploadPercent}%...`
                          : 'Sharing...'}
                      </span>
                    </>
                  ) : (
                    <span>Share to Story</span>
                  )}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Full-Screen Facebook Story Viewer Modal */}
      <AnimatePresence>
        {viewerState && activeViewerGroup && activeViewerStory && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-zinc-950/95 backdrop-blur-md flex items-center justify-center p-0 sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-label="Story viewer"
          >
            {/* Desktop Previous Author Arrow */}
            <button
              type="button"
              onClick={() => stepStory('prev')}
              aria-label="Previous story"
              className="hidden sm:flex w-11 h-11 rounded-full glass-icon-overlay items-center justify-center mr-4 cursor-pointer"
            >
              <ChevronLeft className="w-6 h-6" aria-hidden="true" />
            </button>

            <div
              className={`relative w-full max-w-[430px] h-[100dvh] sm:h-[90dvh] sm:max-h-[820px] rounded-none sm:rounded-2xl pt-safe pb-safe overflow-hidden bg-gradient-to-b ${getStoryBgClass(
                activeViewerStory.bg_tone,
              )} shadow-2xl flex flex-col border-0 sm:border border-white/15`}
              onMouseDown={() => setIsStoryPaused(true)}
              onMouseUp={() => setIsStoryPaused(false)}
              onTouchStart={() => setIsStoryPaused(true)}
              onTouchEnd={() => setIsStoryPaused(false)}
            >
              {/* Top Segmented Progress Bars */}
              <div className="relative z-20 px-3 pt-3 flex items-center gap-1">
                {activeViewerGroup.stories.map((st, idx) => {
                  const pct =
                    idx < viewerState.storyIndex
                      ? 100
                      : idx === viewerState.storyIndex
                        ? storyProgress
                        : 0;
                  return (
                    <div
                      key={st.id}
                      className="flex-1 h-1 rounded-full bg-white/30 overflow-hidden"
                    >
                      <div
                        className="h-full bg-white transition-[width] duration-75"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  );
                })}
              </div>

              {/* Story Top Author Header */}
              <div className="relative z-20 px-3 py-2.5 flex items-center justify-between gap-2 bg-gradient-to-b from-black/65 via-black/35 to-transparent">
                <button
                  type="button"
                  onClick={() => {
                    setViewerState(null);
                    onOpenProfile(activeViewerGroup.user_id);
                  }}
                  className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                >
                  <AvatarBadge
                    avatarUrl={activeViewerGroup.author_avatar || null}
                    name={activeViewerGroup.author_name}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="text-sm font-bold text-white truncate">
                        {activeViewerGroup.user_id === user.id
                          ? 'Your Story'
                          : activeViewerGroup.author_name}
                      </span>
                      <UserBadges
                        isOwner={activeViewerGroup.author_is_owner}
                        isDeveloper={
                          Boolean(membersMap?.[activeViewerGroup.user_id]?.is_developer) ||
                          Boolean(verificationMap[activeViewerGroup.user_id]?.is_developer) ||
                          developerUserIds.includes(activeViewerGroup.user_id) ||
                          (activeViewerGroup.user_id === user.id && isDeveloper)
                        }
                        isVerified={activeViewerGroup.author_is_verified}
                        compact
                      />
                    </div>
                    <p className="text-[11px] text-white/80">
                      {formatRelativeOrClock(activeViewerStory.created_at)}
                    </p>
                  </div>
                </button>

                <div
                  className="flex items-center gap-1.5 shrink-0"
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                >
                  {activeViewerGroup.user_id === user.id && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setViewerState(null);
                          setShowStoryViewersSheet(false);
                          setIsStoryArchiveOpen(true);
                        }}
                        title="Open Story Archive"
                        aria-label="Open Story Archive"
                        className="w-10 h-10 sm:w-8 sm:h-8 rounded-full glass-icon-overlay flex items-center justify-center cursor-pointer"
                      >
                        <History className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => storyFileInputRef.current?.click()}
                        title="Add another photo or video story"
                        className="w-10 h-10 sm:w-8 sm:h-8 rounded-full glass-icon-overlay flex items-center justify-center cursor-pointer"
                      >
                        <Plus className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </>
                  )}
                  {activeViewerIsVideo && (
                    <button
                      type="button"
                      onClick={() => setIsStoryMuted((m) => !m)}
                      aria-label={isStoryMuted ? 'Unmute video story' : 'Mute video story'}
                      title={isStoryMuted ? 'Unmute video' : 'Mute video'}
                      className="w-10 h-10 sm:w-8 sm:h-8 rounded-full glass-icon-overlay flex items-center justify-center cursor-pointer"
                    >
                      {isStoryMuted ? (
                        <VolumeX className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Volume2 className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsStoryPaused((p) => !p)}
                    aria-label={isStoryPaused ? 'Resume story' : 'Pause story'}
                    className="w-10 h-10 sm:w-8 sm:h-8 rounded-full glass-icon-overlay flex items-center justify-center cursor-pointer"
                  >
                    {isStoryPaused ? (
                      <Play className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Pause className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                  {(activeViewerStory.user_id === user.id || isOwner) && (
                    <button
                      type="button"
                      disabled={deletingStoryId === activeViewerStory.id}
                      onClick={() => void handleDeleteStory(activeViewerStory)}
                      aria-label="Delete story"
                      className="w-10 h-10 sm:w-8 sm:h-8 rounded-full glass-icon-overlay hover:bg-red-600/85! flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setShowStoryViewersSheet(false);
                      setViewerState(null);
                    }}
                    aria-label="Close story viewer"
                    className="w-10 h-10 sm:w-8 sm:h-8 rounded-full glass-icon-overlay flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Story Media + Tap Left/Right Zones */}
              <div className="relative flex-1 min-h-0 flex items-center justify-center">
                {activeViewerIsVideo ? (
                  <video
                    key={activeViewerStory.id}
                    ref={storyVideoRef}
                    src={activeViewerStory.media_url}
                    playsInline
                    autoPlay
                    muted={isStoryMuted}
                    preload="auto"
                    onTimeUpdate={(e) => {
                      const v = e.currentTarget;
                      if (v.duration > 0 && Number.isFinite(v.duration)) {
                        setStoryProgress(Math.min(100, (v.currentTime / v.duration) * 100));
                      }
                    }}
                    onEnded={() => stepStory('next')}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <img
                    src={activeViewerStory.media_url}
                    alt={activeViewerStory.caption || 'Story photo'}
                    className="w-full h-full object-contain"
                  />
                )}

                <button
                  type="button"
                  onClick={() => stepStory('prev')}
                  aria-label="Previous slide"
                  className="absolute inset-y-0 left-0 w-1/3 z-10 cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => stepStory('next')}
                  aria-label="Next slide"
                  className="absolute inset-y-0 right-0 w-2/3 z-10 cursor-pointer"
                />

                {activeViewerStory.caption && (
                  <div className="absolute bottom-4 inset-x-4 z-20 px-4 py-2.5 rounded-xl bg-black/60 backdrop-blur-xs text-white text-sm font-medium text-center pointer-events-none">
                    {activeViewerStory.caption}
                  </div>
                )}
              </div>

              {/* Owner-Only Facebook-Style Story Viewers Bar */}
              {activeViewerStory.user_id === user.id ? (
                <div className="relative z-20 px-3.5 py-3 bg-gradient-to-t from-black/85 via-black/45 to-transparent">
                  {(() => {
                    const slideViewers = storyViewsByStoryId[activeViewerStory.id] ?? [];
                    return (
                      <button
                        type="button"
                        onClick={() => {
                          setIsStoryPaused(true);
                          setShowStoryViewersSheet(true);
                          void fetchStoryViewers(
                            activeViewerStory.id,
                            activeViewerStory.user_id,
                            user.id,
                          ).then((list) => {
                            setStoryViewsByStoryId((prev) => ({
                              ...prev,
                              [activeViewerStory.id]: list,
                            }));
                          });
                        }}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white/12 hover:bg-white/20 backdrop-blur-md border border-white/20 flex items-center justify-between gap-3 text-white transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {slideViewers.length > 0 ? (
                            <div className="flex items-center -space-x-2 shrink-0">
                              {slideViewers.slice(0, 3).map((v) => {
                                const resolvedViewer = resolvePublicAuthor(
                                  v.viewer_id,
                                  v.viewer_name,
                                  v.viewer_avatar,
                                );
                                return (
                                  <UserAvatar
                                    key={v.viewer_id}
                                    src={resolvedViewer.avatar}
                                    name={resolvedViewer.name}
                                    className="w-6 h-6 ring-2 ring-black/70"
                                    fallbackClassName="bg-[#881337] text-white font-bold"
                                    initialsClassName="text-[10px]"
                                  />
                                );
                              })}
                            </div>
                          ) : (
                            <Eye className="w-4 h-4 text-white/80 shrink-0" aria-hidden="true" />
                          )}
                          <span className="text-xs sm:text-sm font-semibold truncate tabular-nums">
                            {slideViewers.length === 0
                              ? 'No viewers yet'
                              : slideViewers.length === 1
                                ? `Viewed by ${resolvePublicAuthor(slideViewers[0].viewer_id, slideViewers[0].viewer_name, slideViewers[0].viewer_avatar).name}`
                                : `Viewed by ${slideViewers.length} people`}
                          </span>
                        </div>
                        <span className="text-[11px] font-medium text-white/80 shrink-0">
                          See who saw
                        </span>
                      </button>
                    );
                  })()}
                </div>
              ) : (
                /* Story Bottom Messenger Quick Reply for non-owners */
                onSendStoryReply && (
                  <div className="relative z-20 px-3 py-3 bg-gradient-to-t from-black/80 to-black/30">
                    {storyReplyNotice && (
                      <p className="text-[11px] font-semibold text-emerald-300 text-center mb-1.5">
                        {storyReplyNotice}
                      </p>
                    )}
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={storyReplyText}
                        onFocus={() => setIsStoryPaused(true)}
                        onBlur={() => setIsStoryPaused(false)}
                        onChange={(e) => setStoryReplyText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleSendStoryReply();
                          }
                        }}
                        placeholder={`Reply to ${activeViewerGroup.author_name}...`}
                        className="flex-1 px-4 py-2 min-h-[40px] text-sm rounded-full bg-white/15 border border-white/25 text-white placeholder:text-white/70 focus:outline-none focus:border-white"
                      />
                      <button
                        type="button"
                        disabled={!storyReplyText.trim() || isSendingStoryReply}
                        onClick={() => void handleSendStoryReply()}
                        aria-label="Send story reply"
                        className="w-10 h-10 rounded-full bg-[#0084FF] text-white flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-45"
                      >
                        {isSendingStoryReply ? (
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <Send className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>
                )
              )}

              {/* Owner-Only Facebook-Style Story Viewers Drawer inside Story Card */}
              <AnimatePresence>
                {showStoryViewersSheet && activeViewerStory.user_id === user.id && (
                  <motion.div
                    initial={{ y: '100%' }}
                    animate={{ y: 0 }}
                    exit={{ y: '100%' }}
                    transition={{ type: 'spring', damping: 28, stiffness: 320 }}
                    onMouseDown={(e) => e.stopPropagation()}
                    onMouseUp={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                    onTouchEnd={(e) => e.stopPropagation()}
                    className="absolute inset-x-0 bottom-0 z-30 h-[62%] rounded-t-2xl bg-zinc-950/92 backdrop-blur-xl border-t border-white/15 flex flex-col shadow-2xl"
                  >
                    <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Eye className="w-4 h-4 text-rose-400 shrink-0" aria-hidden="true" />
                        <h3 className="text-sm font-bold text-white truncate tabular-nums">
                          Story Viewers · {(storyViewsByStoryId[activeViewerStory.id] ?? []).length}
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setShowStoryViewersSheet(false);
                          setIsStoryPaused(false);
                        }}
                        aria-label="Close viewers list"
                        className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="flex-1 overflow-y-auto px-3 py-2.5 space-y-1">
                      {isLoadingStoryViewers &&
                      (storyViewsByStoryId[activeViewerStory.id] ?? []).length === 0 ? (
                        <div className="py-10 flex items-center justify-center gap-2 text-xs text-zinc-300">
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                          <span>Loading viewers...</span>
                        </div>
                      ) : (storyViewsByStoryId[activeViewerStory.id] ?? []).length === 0 ? (
                        <div className="py-10 text-center space-y-1.5 px-4">
                          <Eye className="w-7 h-7 mx-auto text-zinc-500" aria-hidden="true" />
                          <p className="text-sm font-semibold text-white">No viewers yet</p>
                          <p className="text-xs text-zinc-400">
                            As soon as someone opens your story, you&apos;ll see who viewed it here.
                          </p>
                        </div>
                      ) : (
                        (storyViewsByStoryId[activeViewerStory.id] ?? []).map((viewer) => {
                          const vOwner =
                            viewer.viewer_is_owner ||
                            Boolean(verificationMap[viewer.viewer_id]?.is_owner);
                          const vDev =
                            Boolean(membersMap?.[viewer.viewer_id]?.is_developer) ||
                            Boolean(verificationMap[viewer.viewer_id]?.is_developer) ||
                            developerUserIds.includes(viewer.viewer_id);
                          const vVerified =
                            viewer.viewer_is_verified ||
                            Boolean(verificationMap[viewer.viewer_id]?.is_verified);

                          const resolvedViewer = resolvePublicAuthor(
                            viewer.viewer_id,
                            viewer.viewer_name,
                            viewer.viewer_avatar,
                          );
                          return (
                            <button
                              key={`${viewer.story_id}-${viewer.viewer_id}`}
                              type="button"
                              onClick={() => {
                                setShowStoryViewersSheet(false);
                                setViewerState(null);
                                onOpenProfile(viewer.viewer_id);
                              }}
                              className="w-full p-2.5 rounded-xl hover:bg-white/10 transition-colors flex items-center justify-between gap-3 text-left cursor-pointer"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <AvatarBadge
                                  avatarUrl={resolvedViewer.avatar}
                                  name={resolvedViewer.name}
                                  size="sm"
                                />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1 min-w-0">
                                    <span className="text-sm font-semibold text-white truncate">
                                      {resolvedViewer.name}
                                    </span>
                                    <UserBadges
                                      isOwner={vOwner}
                                      isDeveloper={vDev}
                                      isVerified={vVerified}
                                      compact
                                    />
                                  </div>
                                  <p className="text-[11px] text-zinc-400">
                                    Viewed {formatRelativeOrClock(viewer.viewed_at)}
                                  </p>
                                </div>
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Desktop Next Author Arrow */}
            <button
              type="button"
              onClick={() => stepStory('next')}
              aria-label="Next story"
              className="hidden sm:flex w-11 h-11 rounded-full glass-icon-overlay items-center justify-center ml-4 cursor-pointer"
            >
              <ChevronRight className="w-6 h-6" aria-hidden="true" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Facebook-Style Share Post Modal */}
      <AnimatePresence>
        {sharePost && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSharePost(null)}
            className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Share post"
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg glass-modal rounded-2xl overflow-hidden flex flex-col max-h-[88vh]"
            >
              <div className="px-4 py-3 border-b border-black/[0.06] dark:border-white/[0.08] glass-bar flex items-center justify-between">
                <h2 className="text-base font-bold text-[#050505] dark:text-white">Share</h2>
                <button
                  type="button"
                  onClick={() => setSharePost(null)}
                  aria-label="Close share dialog"
                  className="w-8 h-8 rounded-full glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 text-[#050505] dark:text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="p-4 space-y-4 overflow-y-auto">
                {/* 1. Share Now to Feed */}
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2.5">
                    {isAnonSpace ? (
                      <AnonymousPixelAvatar
                        seedId={user.id}
                        alt={anonNickname || 'Anonymous'}
                        className="w-9 h-9 rounded-full border border-[#F6DF8D]/35 bg-[#1A102B]"
                      />
                    ) : (
                      <AvatarBadge avatarUrl={avatarUrl} name={displayName} size="sm" />
                    )}
                    <div>
                      <p className="text-sm font-bold text-[#050505] dark:text-white">
                        {isAnonSpace ? anonNickname || 'Anonymous' : displayName}
                      </p>
                      <p className="text-[11px] text-[#65676B] dark:text-zinc-200">
                        {isAnonSpace ? 'Share to Anonymous Feed' : 'Share Now to News Feed'}
                      </p>
                    </div>
                  </div>

                  <textarea
                    rows={2}
                    value={shareQuote}
                    onChange={(e) => setShareQuote(e.target.value)}
                    placeholder="Say something about this..."
                    className="w-full resize-none rounded-xl glass-input px-3.5 py-2.5 text-sm text-[#050505] dark:text-white placeholder:text-[#65676B] dark:placeholder:text-zinc-300 focus:outline-none focus:ring-1 focus:ring-[#1877F2]"
                  />

                  {(() => {
                    const nested = parseFeedRepostCaption(sharePost.caption);
                    const liveNestedOrig = nested.repost ? postsById.get(nested.repost.id) : undefined;
                    const origAuthor = nested.repost
                      ? nested.repost.isAnonymous
                        ? resolveAnonDisplayLabel(
                            liveNestedOrig?.author_name || nested.repost.author,
                            Boolean(liveNestedOrig && liveNestedOrig.user_id === user.id),
                          )
                        : resolvePublicAuthor(
                            nested.repost.userId,
                            liveNestedOrig?.author_name || nested.repost.author,
                            nested.repost.avatar,
                          ).name
                      : sharePost.is_anonymous || sharePost.author_name === 'Anonymous'
                        ? resolveAnonDisplayLabel(
                            sharePost.author_name,
                            sharePost.user_id === user.id,
                          )
                        : resolvePublicAuthor(
                            sharePost.user_id,
                            sharePost.author_name,
                            sharePost.author_avatar,
                          ).name;
                    const origCaption = nested.repost ? nested.repost.caption : sharePost.caption;
                    const origMedia = nested.repost?.media?.length
                      ? nested.repost.media
                      : sharePost.media;
                    const origFirstImage = origMedia.find((m) => m.type === 'image');
                    return (
                      <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl glass-subtle">
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-[#050505] dark:text-white truncate">
                            Original post by {origAuthor}
                          </p>
                          <p className="text-xs text-[#65676B] dark:text-zinc-200 truncate">
                            {origCaption || `${origMedia.length} attachment(s)`}
                          </p>
                        </div>
                        {origFirstImage && (
                          <img
                            src={origFirstImage.url}
                            alt=""
                            className="w-11 h-11 rounded-lg object-cover shrink-0"
                          />
                        )}
                      </div>
                    );
                  })()}

                  <button
                    type="button"
                    disabled={isSharingToFeed}
                    onClick={() => void handleShareNowToFeed()}
                    className="w-full py-2.5 min-h-[42px] rounded-xl bg-[#1877F2] hover:bg-[#166FE5] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {isSharingToFeed ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>Sharing...</span>
                      </>
                    ) : (
                      <>
                        <Repeat2 className="w-4 h-4" aria-hidden="true" />
                        <span>Share Now</span>
                      </>
                    )}
                  </button>
                </div>

                {shareError && (
                  <p className="text-xs text-red-700 dark:text-red-200 bg-red-500/10 backdrop-blur-md border border-red-400/25 rounded-lg px-3 py-2">
                    {shareError}
                  </p>
                )}

                {/* 2. Send in Messenger */}
                <div className="pt-3 border-t border-black/[0.06] dark:border-white/[0.08] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#050505] dark:text-white">Send in Messenger</h3>
                    <button
                      type="button"
                      onClick={() => void handleCopySharePost(sharePost)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 text-xs font-semibold text-[#050505] dark:text-white cursor-pointer"
                    >
                      {copiedPostId === sharePost.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                          <span className="text-emerald-700 dark:text-emerald-300">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Copy Post</span>
                        </>
                      )}
                    </button>
                  </div>

                  {onSendPostToWorldChat && (
                    <div className="flex items-center justify-between gap-3 p-2.5 rounded-xl glass-subtle">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-full bg-[#0084FF] text-white flex items-center justify-center shrink-0">
                          <Globe className="w-4 h-4" aria-hidden="true" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#050505] dark:text-white truncate">
                            World Chat
                          </p>
                          <p className="text-[11px] text-[#65676B] dark:text-zinc-200">Community group chat</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={sendingShareTargetId === '__world__' || sentShareTargets.__world__}
                        onClick={() => void handleSendPostToWorld()}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer ${
                          sentShareTargets.__world__
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-[#0084FF]/15 hover:bg-[#0084FF]/25 text-[#0084FF] dark:text-sky-300'
                        }`}
                      >
                        {sentShareTargets.__world__
                          ? 'Sent'
                          : sendingShareTargetId === '__world__'
                            ? 'Sending...'
                            : 'Send'}
                      </button>
                    </div>
                  )}

                  {onSendPostToDm && (
                    <>
                      <input
                        type="search"
                        value={shareMemberQuery}
                        onChange={(e) => setShareMemberQuery(e.target.value)}
                        placeholder="Search friends to send..."
                        className="w-full px-3.5 py-2 text-xs glass-input text-[#050505] dark:text-white dark:placeholder:text-zinc-300 rounded-full focus:outline-none focus:ring-1 focus:ring-[#0084FF]"
                      />
                      <div className="max-h-44 overflow-y-auto space-y-1.5">
                        {shareableMembers.slice(0, 12).map((member) => {
                          const isSent = Boolean(sentShareTargets[member.user_id]);
                          const isSendingThis = sendingShareTargetId === member.user_id;
                          return (
                            <div
                              key={member.user_id}
                              className="flex items-center justify-between gap-2.5 px-2 py-1.5 rounded-xl hover:bg-[#F7F8FA] dark:hover:bg-zinc-800"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <AvatarBadge
                                  avatarUrl={member.avatar_url || null}
                                  name={member.display_name}
                                  size="sm"
                                />
                                <span className="text-sm font-semibold text-[#050505] dark:text-white truncate">
                                  {member.display_name}
                                </span>
                              </div>
                              <button
                                type="button"
                                disabled={isSent || isSendingThis}
                                onClick={() => void handleSendPostToMember(member.user_id)}
                                className={`px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer shrink-0 ${
                                  isSent
                                    ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-[#E7F3FF] dark:bg-sky-950/60 hover:bg-[#DBEAFE] dark:hover:bg-sky-900/60 text-[#0084FF] dark:text-sky-300'
                                }`}
                              >
                                {isSent ? 'Sent' : isSendingThis ? 'Sending...' : 'Send'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Picture Lightbox (Supports up to 100 photos cleanly) */}
      <AnimatePresence>
        {lightbox && (
          <motion.div
            key="feed-lightbox"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setLightbox(null)}
            className="fixed inset-0 z-50 bg-zinc-950/95 backdrop-blur-xs flex items-center justify-center p-4 sm:p-8"
            role="dialog"
            aria-modal="true"
            aria-label="Picture viewer"
          >
            <div className="absolute top-4 right-4 flex items-center gap-2 z-10">
              {lightbox.images[lightbox.index]?.url && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const activeImg = lightbox.images[lightbox.index];
                    if (activeImg?.url) {
                      handleCopyFeedPicture(activeImg.url);
                    }
                  }}
                  aria-label="Copy picture"
                  className="h-11 px-4 rounded-full bg-zinc-900/80 hover:bg-zinc-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  {copiedPictureUrl === lightbox.images[lightbox.index]?.url ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-300" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" aria-hidden="true" />
                      <span>Copy picture</span>
                    </>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setLightbox(null)}
                aria-label="Close picture viewer"
                className="w-11 h-11 rounded-full bg-zinc-900/80 hover:bg-zinc-800 text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {lightbox.images.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setLightbox((prev) =>
                      prev
                        ? {
                            ...prev,
                            index:
                              (prev.index - 1 + prev.images.length) % prev.images.length,
                          }
                        : null,
                    );
                  }}
                  aria-label="Previous picture"
                  className="absolute left-3 sm:left-6 w-11 h-11 rounded-full bg-zinc-900/80 hover:bg-zinc-800 text-white flex items-center justify-center transition-colors cursor-pointer z-10"
                >
                  <ChevronLeft className="w-5 h-5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setLightbox((prev) =>
                      prev
                        ? {
                            ...prev,
                            index: (prev.index + 1) % prev.images.length,
                          }
                        : null,
                    );
                  }}
                  aria-label="Next picture"
                  className="absolute right-3 sm:right-6 w-11 h-11 rounded-full bg-zinc-900/80 hover:bg-zinc-800 text-white flex items-center justify-center transition-colors cursor-pointer z-10"
                >
                  <ChevronRight className="w-5 h-5" aria-hidden="true" />
                </button>
              </>
            )}

            <motion.div
              key={lightbox.images[lightbox.index]?.url}
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
              onClick={(e) => e.stopPropagation()}
              className="max-w-5xl w-full max-h-[90dvh] flex flex-col items-center gap-3"
            >
              <img
                src={lightbox.images[lightbox.index]?.url}
                alt={lightbox.images[lightbox.index]?.alt}
                referrerPolicy="no-referrer"
                className="max-w-full max-h-[72dvh] object-contain rounded-xl"
              />
              {lightbox.images.length > 1 && (
                <>
                  <div className="text-xs font-mono text-zinc-300 tabular-nums">
                    {lightbox.index + 1} / {lightbox.images.length}
                  </div>
                  <div className="flex items-center gap-1.5 max-w-full overflow-x-auto px-2 py-1">
                    {lightbox.images.map((item, thumbIdx) => (
                      <button
                        key={`${item.url}-${thumbIdx}`}
                        type="button"
                        onClick={() =>
                          setLightbox((prev) => (prev ? { ...prev, index: thumbIdx } : null))
                        }
                        aria-label={`View photo ${thumbIdx + 1}`}
                        className={`w-11 h-11 rounded-lg overflow-hidden border-2 shrink-0 transition-all cursor-pointer ${
                          thumbIdx === lightbox.index
                            ? 'border-[#1877F2] scale-105'
                            : 'border-transparent opacity-60 hover:opacity-100'
                        }`}
                      >
                        <img
                          src={item.url}
                          alt={`Thumbnail ${thumbIdx + 1}`}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Facebook-Style Who Liked / Reacted Modal */}
      <AnimatePresence>
        {inspectingReactionsPostId &&
          (() => {
            const postReactions = reactionsByPostId[inspectingReactionsPostId] ?? [];
            const groupedTabs = REACTION_OPTIONS.map((opt) => ({
              ...opt,
              count: postReactions.filter((r) => r.reaction === opt.id).length,
            }))
              .filter((g) => g.count > 0)
              .sort((a, b) => b.count - a.count);
            const visibleReactions =
              reactionFilterTab === 'all'
                ? postReactions
                : postReactions.filter((r) => r.reaction === reactionFilterTab);

            return (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setInspectingReactionsPostId(null)}
                className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
                role="dialog"
                aria-modal="true"
                aria-label="People who reacted"
              >
                <motion.div
                  initial={{ scale: 0.96, opacity: 0, y: 6 }}
                  animate={{ scale: 1, opacity: 1, y: 0 }}
                  exit={{ scale: 0.96, opacity: 0, y: 6 }}
                  transition={{ duration: 0.16 }}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-md glass-modal rounded-2xl overflow-hidden flex flex-col max-h-[82vh]"
                >
                  {/* Header + Reaction Filter Tabs */}
                  <div className="px-4 pt-3.5 pb-0 border-b border-black/[0.06] dark:border-white/[0.08] glass-bar shrink-0">
                    <div className="flex items-center justify-between gap-2 pb-2.5">
                      <div className="flex items-center gap-2">
                        <h2 className="text-base font-bold text-[#050505] dark:text-white">
                          Reactions
                        </h2>
                        <span className="text-xs font-mono font-semibold text-[#65676B] dark:text-zinc-300 tabular-nums">
                          {postReactions.length}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setInspectingReactionsPostId(null)}
                        aria-label="Close reactions list"
                        className="w-9 h-9 rounded-full glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 text-[#050505] dark:text-white flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1 overflow-x-auto scrollbar-none">
                      <button
                        type="button"
                        onClick={() => setReactionFilterTab('all')}
                        className={`px-3 py-2 text-xs font-bold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                          reactionFilterTab === 'all'
                            ? 'border-[#1877F2] text-[#1877F2] dark:text-sky-400'
                            : 'border-transparent text-[#65676B] dark:text-zinc-300 hover:text-[#050505] dark:hover:text-white'
                        }`}
                      >
                        All ({postReactions.length})
                      </button>
                      {groupedTabs.map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setReactionFilterTab(tab.id)}
                          className={`px-3 py-2 text-xs font-bold border-b-2 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                            reactionFilterTab === tab.id
                              ? 'border-[#1877F2] text-[#1877F2] dark:text-sky-400'
                              : 'border-transparent text-[#65676B] dark:text-zinc-300 hover:text-[#050505] dark:hover:text-white'
                          }`}
                        >
                          <span className="text-sm leading-none">{tab.symbol}</span>
                          <span className="tabular-nums">{tab.count}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Reactor Rows */}
                  <div className="p-3 overflow-y-auto space-y-1">
                    {visibleReactions.length === 0 ? (
                      <p className="py-8 text-center text-sm text-[#65676B] dark:text-zinc-300">
                        No reactions in this category yet.
                      </p>
                    ) : (
                      visibleReactions.map((r) => {
                        const member = membersMap?.[r.user_id];
                        const reactorName =
                          r.user_id === user.id
                            ? displayName
                            : member?.display_name || r.user_name || 'ONEWALL Member';
                        const reactorAvatar =
                          r.user_id === user.id
                            ? avatarUrl
                            : member?.avatar_url || r.user_avatar || null;
                        const opt = REACTION_OPTIONS.find((o) => o.id === r.reaction);
                        const isSelf = r.user_id === user.id;
                        const isFollowing = myFollowingIds.has(r.user_id);
                        const isFriend = isFollowing && myFollowerIds.has(r.user_id);

                        return (
                          <div
                            key={r.id || `${r.post_id}-${r.user_id}`}
                            className="flex items-center justify-between gap-3 px-2 py-2 rounded-xl hover:bg-black/[0.04] dark:hover:bg-white/[0.05] transition-colors"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setInspectingReactionsPostId(null);
                                onOpenProfile(r.user_id);
                              }}
                              className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                            >
                              <div className="relative shrink-0">
                                <AvatarBadge
                                  avatarUrl={reactorAvatar}
                                  name={reactorName}
                                  size="md"
                                />
                                {opt && (
                                  <span
                                    title={opt.label}
                                    className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-white dark:bg-zinc-900 border border-black/10 dark:border-white/15 flex items-center justify-center text-xs shadow-xs"
                                  >
                                    {opt.symbol}
                                  </span>
                                )}
                              </div>

                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1 min-w-0">
                                  <span className="text-sm font-semibold text-[#050505] dark:text-white truncate hover:underline">
                                    {reactorName}
                                  </span>
                                  <UserBadges
                                    isOwner={
                                      Boolean(verificationMap[r.user_id]?.is_owner) ||
                                      Boolean(member?.is_owner) ||
                                      (isSelf && isOwner)
                                    }
                                    isDeveloper={
                                      Boolean(verificationMap[r.user_id]?.is_developer) ||
                                      Boolean(member?.is_developer) ||
                                      developerUserIds.includes(r.user_id) ||
                                      (isSelf && isDeveloper)
                                    }
                                    isVerified={
                                      Boolean(verificationMap[r.user_id]?.is_verified) ||
                                      Boolean(member?.is_verified) ||
                                      (isSelf && isVerified)
                                    }
                                    compact
                                  />
                                </div>
                                <p className="text-xs text-[#65676B] dark:text-zinc-300 truncate">
                                  {opt ? `${opt.label}d` : 'Reacted'} ·{' '}
                                  {formatRelativeOrClock(r.created_at)}
                                </p>
                              </div>
                            </button>

                            {isSelf ? (
                              <span className="text-xs font-semibold text-[#65676B] dark:text-zinc-300 px-2.5 shrink-0">
                                You
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onToggleFollow(r.user_id)}
                                className={`inline-flex items-center gap-1 px-3 py-1.5 min-h-[34px] rounded-lg text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                                  isFollowing
                                    ? 'glass-subtle text-[#050505] dark:text-zinc-200 hover:bg-white/80 dark:hover:bg-zinc-800'
                                    : 'bg-[#E7F3FF] dark:bg-sky-950/60 text-[#1877F2] dark:text-sky-300 hover:bg-[#DBEAFE]'
                                }`}
                              >
                                {isFollowing ? (
                                  <>
                                    <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>{isFriend ? 'Friends' : 'Following'}</span>
                                  </>
                                ) : (
                                  <>
                                    <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>Follow</span>
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </motion.div>
              </motion.div>
            );
          })()}
      </AnimatePresence>

      <AnonymousNicknameModal
        isOpen={Boolean(anonModalState?.open)}
        userId={user.id}
        initialNickname={anonNickname}
        isFirstTime={anonModalState?.isFirstTime ?? true}
        blockedWords={isOwner ? [] : blockedWords}
        onClose={() => setAnonModalState(null)}
        onSaved={(savedNick) => {
          const cb = anonModalState?.onSavedCallback;
          setAnonModalState(null);
          showToast({
            type: 'success',
            title: `Anonymous persona set to ${savedNick}`,
          });
          cb?.(savedNick);
        }}
      />

      <ReportModal
        target={reportTarget}
        reporterId={user.id}
        reporterName={displayName}
        onClose={() => setReportTarget(null)}
      />

      <StoryArchiveModal
        isOpen={isStoryArchiveOpen}
        onClose={() => setIsStoryArchiveOpen(false)}
        user={user}
        displayName={displayName}
        avatarUrl={avatarUrl}
        isOwner={isOwner}
        isVerified={isVerified}
        verificationMap={verificationMap}
        membersMap={membersMap}
        developerUserIds={developerUserIds}
        onOpenProfile={onOpenProfile}
        onStoryCreated={onStoryCreated}
        onStoryDeleted={onStoryDeleted}
      />
    </div>
  );
}
