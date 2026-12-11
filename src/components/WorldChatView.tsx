import type { User } from '@supabase/supabase-js';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  BadgeCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  CornerUpLeft,
  Download,
  ExternalLink,
  EyeOff,
  Flag,
  Globe2,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  Maximize2,
  MessageCircle,
  Pencil,
  RefreshCw,
  Search,
  Send,
  Smile,
  ThumbsUp,
  Trash2,
  Users,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useViewport } from '../hooks/useViewport';
import { UserAvatar } from './UserAvatar';
import {
  copyPictureToClipboard,
  detectClipboardCopiedPictureUrl,
  extractImmediateClipboardImageFile,
  fetchCopiedPictureAsFile,
} from '../lib/imageClipboard';
import {
  getMessageGroupMeta,
  getMessengerBubbleRadiusClass,
} from '../lib/messageGrouping';
import {
  AnonymousPixelAvatar,
  getStoredAnonNickname,
  hasConfiguredAnonNickname,
  useAnonymousNickname,
} from '../lib/pixelAvatar';
import { parseSharedPostMessage, SharedPostCard } from '../lib/sharedPost';
import {
  type ChatSetupReason,
  ChatSetupError,
  deleteWorldChatMessage,
  sendWorldChatMessage,
  subscribeToWorldChatTyping,
  WORLD_CHAT_SETUP_SQL,
  type WorldChatTypingController,
} from '../services/chatService';
import { uploadFeedMediaFiles, validateFeedFile } from '../services/feedService';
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
import { useMessageReactions } from '../services/messageReactionsService';
import type { VerificationMap } from '../services/verificationService';
import { type ChatFilterMode, type WorldChatMessage } from '../types/chat';
import type { OnlineUserPresence } from '../types/presence';
import { AnonymousNicknameModal } from './AnonymousNicknameModal';
import { ExpandableText } from './ExpandableText';
import { LinkPreviewCard } from './LinkPreviewCard';
import { MessageReactionPicker, MessageReactionPills } from './MessageReactions';
import {
  MessengerReplyComposerBar,
  MessengerReplyThread,
} from './MessengerReplyPreview';
import type { ResolvedMemberProfile } from './ProfileView';
import { ReportModal, type ReportTargetRequest } from './ReportModal';
import {
  findMentionQuery,
  insertMentionToken,
  MentionSuggestionsPopover,
} from './RichTextWithMentions';
import { UserBadges } from './RoleBadge';
import { useToast } from './ToastProvider';

const WORLD_CHAT_EMOJIS = ['😀', '😂', '❤️', '🔥', '👍', '🎉', '🙌', '🤔', '😢', '👏', '💯'];

interface WorldChatViewProps {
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
  chatSlowModeSeconds?: number;
  blockedWords?: string[];
  featureFlags?: FeatureFlags;
  contentPolicies?: ContentPolicyConfig;
  requireVerifiedToPost?: boolean;
  onlineCount: number;
  onlineUsers?: OnlineUserPresence[];
  isPresenceConnected?: boolean;
  messages: WorldChatMessage[];
  isLoading: boolean;
  isRefreshing: boolean;
  setupReason: ChatSetupReason | null;
  errorBanner: string | null;
  filterMode: ChatFilterMode;
  searchQuery: string;
  selectedMessageId: string | null;
  composerInputRef?: React.RefObject<HTMLTextAreaElement | null>;
  onFilterChange: (mode: ChatFilterMode) => void;
  onSearchChange?: (value: string) => void;
  onBackToThreads?: () => void;
  onRefresh: () => void;
  onRetrySetup: () => void;
  onMessageSent: (msg: WorldChatMessage) => void;
  onMessageDeleted: (id: string) => void;
  onServiceError: (err: unknown) => void;
  onOpenVerifyModal: () => void;
  onOpenOnlineUsers: () => void;
  onOpenProfile?: (userId: string) => void;
  onOpenFeedPost?: (postId: string) => void;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'U'
  );
}

function formatMessageTime(iso: string): string {
  if (!iso) return 'Now';
  try {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return 'Now';
  }
}

function getDateKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Today';
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function formatDateDivider(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Today';
  const now = new Date();
  const todayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const yesterdayKey = `${yesterday.getFullYear()}-${yesterday.getMonth()}-${yesterday.getDate()}`;
  const targetKey = getDateKey(iso);
  if (targetKey === todayKey) return 'Today';
  if (targetKey === yesterdayKey) return 'Yesterday';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(d);
}

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface GalleryPhoto {
  url: string;
  name: string;
  author: string;
  createdAt: string;
  messageId: string;
}

function ChatImageAttachment({
  url,
  name,
  isOwn,
  onOpenFullScreen,
}: {
  url: string;
  name: string;
  isOwn: boolean;
  onOpenFullScreen: () => void;
}) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs ${
          isOwn
            ? 'bg-black/20 border-white/20 text-white/85'
            : 'glass-subtle text-[#5C434B] dark:text-zinc-300'
        }`}
      >
        <ImageIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="truncate">{name || 'Image unavailable'}</span>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onOpenFullScreen}
      aria-label={`View ${name || 'image'} full screen`}
      className={`group/img relative block w-full max-w-[280px] sm:max-w-[340px] rounded-2xl overflow-hidden border cursor-zoom-in text-left ${
        isOwn ? 'border-white/20 bg-black/15' : 'border-black/10 dark:border-white/10 bg-black/[0.04] dark:bg-white/[0.04]'
      } ${!loaded ? 'min-h-[120px] min-w-[180px]' : ''}`}
    >
      {!loaded && (
        <div
          className={`absolute inset-0 ${isOwn ? 'bg-white/10' : 'bg-black/6 dark:bg-white/8'}`}
          aria-hidden="true"
        />
      )}
      <img
        src={url}
        alt={name || 'Chat photo'}
        onLoad={() => setLoaded(true)}
        onError={() => {
          setLoaded(true);
          setFailed(true);
        }}
        className={`w-full max-h-[260px] sm:max-h-[300px] object-cover transition-transform duration-300 group-hover/img:scale-[1.02] ${
          loaded ? 'opacity-100' : 'opacity-0'
        }`}
      />
      <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-black/65 text-white text-[11px] font-medium opacity-0 group-hover/img:opacity-100 transition-opacity pointer-events-none">
        <Maximize2 className="w-3 h-3" aria-hidden="true" />
        <span>Expand</span>
      </span>
    </button>
  );
}

export function WorldChatView({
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
  chatSlowModeSeconds = 0,
  blockedWords = [],
  featureFlags,
  contentPolicies = DEFAULT_CONTENT_POLICIES,
  requireVerifiedToPost = false,
  onlineCount,
  onlineUsers = [],
  isPresenceConnected = true,
  messages,
  isLoading,
  isRefreshing,
  setupReason,
  errorBanner,
  filterMode,
  searchQuery,
  selectedMessageId,
  composerInputRef,
  onFilterChange,
  onSearchChange,
  onBackToThreads,
  onRefresh,
  onRetrySetup,
  onMessageSent,
  onMessageDeleted,
  onServiceError,
  onOpenVerifyModal,
  onOpenOnlineUsers,
  onOpenProfile,
  onOpenFeedPost,
}: WorldChatViewProps) {
  const viewport = useViewport();
  const { showToast } = useToast();
  const { safety, toggleMuteUser } = useUserSafety(user.id);
  const [draftBody, setDraftBody] = useState('');
  const [composerCursor, setComposerCursor] = useState<number | null>(null);
  const [dismissedPreviewUrls, setDismissedPreviewUrls] = useState<string[]>([]);
  const [suppressedMsgPreviews, setSuppressedMsgPreviews] = useState<Record<string, string[]>>({});
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [reportTarget, setReportTarget] = useState<ReportTargetRequest | null>(null);
  const { anonNickname, hasAnonNickname } = useAnonymousNickname(user);
  const canPostAnonymously = isOwner || featureFlags?.anonymousPosting !== false;
  const [chatSpace, setChatSpace] = useState<'public' | 'anonymous'>('public');
  const isAnonChat = canPostAnonymously && chatSpace === 'anonymous';
  const [anonModalState, setAnonModalState] = useState<{
    open: boolean;
    isFirstTime: boolean;
    enterAfterSave?: boolean;
  } | null>(null);
  const [stagedImage, setStagedImage] = useState<{ file: File; previewUrl: string } | null>(null);
  const [replyTo, setReplyTo] = useState<{
    id: string;
    author: string;
    preview: string;
    thumbnailUrl?: string | null;
  } | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);
  const [typingUsers, setTypingUsers] = useState<Array<{ userId: string; displayName: string }>>(
    [],
  );
  const [isAtBottom, setIsAtBottom] = useState(true);
  const [lightboxState, setLightboxState] = useState<{
    items: GalleryPhoto[];
    index: number;
  } | null>(null);
  const [lightboxZoomed, setLightboxZoomed] = useState(false);
  const [copiedLightbox, setCopiedLightbox] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [swipeReplyOffset, setSwipeReplyOffset] = useState<{ id: string; offset: number } | null>(
    null,
  );
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [activeActionMsgId, setActiveActionMsgId] = useState<string | null>(null);
  const [reactingMsgId, setReactingMsgId] = useState<string | null>(null);
  const [inspectingReactionsMsgId, setInspectingReactionsMsgId] = useState<string | null>(null);

  const { getSummary: getReactionSummary, toggleReaction } = useMessageReactions(
    'world',
    user.id,
    isAnonChat ? anonNickname || 'Anonymous' : displayName,
  );

  const fileInputRef = useRef<HTMLInputElement>(null);
  const localTextareaRef = useRef<HTMLTextAreaElement>(null);
  const textareaRef = composerInputRef ?? localTextareaRef;
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const messageRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const typingControllerRef = useRef<WorldChatTypingController | null>(null);
  const lastTypingEmitRef = useRef<number>(0);
  const prevCountRef = useRef<number>(messages.length);
  const longPressTimerRef = useRef<number | null>(null);
  const touchStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const swipeTrackingRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    isOwn: boolean;
    lockedAxis: 'horizontal' | 'vertical' | null;
    offset: number;
  } | null>(null);
  const suppressNextBubbleClickRef = useRef(false);
  const isAtBottomRef = useRef(true);
  const lastSentAtRef = useRef<number>(0);

  const isChatLockedForUser =
    !isOwner &&
    (Boolean(readOnlyMode?.enabled) ||
      featureFlags?.worldChat === false ||
      (Boolean(requireVerifiedToPost) && !isVerified));
  const canUploadMedia = isOwner || featureFlags?.mediaUploads !== false;
  const showLinkPreviews = featureFlags?.linkPreviews !== false;
  const justSentRef = useRef(false);

  const switchChatSpace = (next: 'public' | 'anonymous') => {
    if (next === chatSpace) return;
    if (next === 'anonymous') {
      if (!canPostAnonymously) return;
      if (!hasConfiguredAnonNickname(user.id, user)) {
        setAnonModalState({ open: true, isFirstTime: true, enterAfterSave: true });
        return;
      }
    }
    typingControllerRef.current?.sendTyping(false);
    setTypingUsers([]);
    setReplyTo(null);
    setActiveActionMsgId(null);
    setReactingMsgId(null);
    setInspectingReactionsMsgId(null);
    setChatSpace(next);
  };

  useEffect(() => {
    if (!canPostAnonymously && chatSpace === 'anonymous') {
      setChatSpace('public');
    }
  }, [canPostAnonymously, chatSpace]);

  useEffect(() => {
    const activeName = isAnonChat ? anonNickname || 'Anonymous' : displayName;
    const typingChannel = isAnonChat
      ? 'onewall-world-chat-anon-typing'
      : 'onewall-world-chat-typing';
    const controller = subscribeToWorldChatTyping(
      user.id,
      activeName,
      (list) => setTypingUsers(list),
      typingChannel,
    );
    typingControllerRef.current = controller;
    return () => {
      typingControllerRef.current = null;
      void controller.cleanup();
    };
  }, [user.id, displayName, isAnonChat, anonNickname]);

  useEffect(() => {
    if (!reactingMsgId && !inspectingReactionsMsgId) return;
    const onGlobalClick = () => {
      setReactingMsgId(null);
      setInspectingReactionsMsgId(null);
    };
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setReactingMsgId(null);
        setInspectingReactionsMsgId(null);
      }
    };
    window.addEventListener('click', onGlobalClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('click', onGlobalClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [reactingMsgId, inspectingReactionsMsgId]);

  useEffect(() => {
    return () => {
      if (stagedImage?.previewUrl) {
        URL.revokeObjectURL(stagedImage.previewUrl);
      }
      if (longPressTimerRef.current) {
        window.clearTimeout(longPressTimerRef.current);
      }
    };
  }, [stagedImage]);

  const onlineUserIds = useMemo(
    () => new Set(onlineUsers.map((person) => person.user_id)),
    [onlineUsers],
  );

  const filteredMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return messages
      .filter((msg) => {
        const msgIsAnon = Boolean(msg.is_anonymous) || msg.author_name === 'Anonymous';
        if (isAnonChat ? !msgIsAnon : msgIsAnon) {
          return false;
        }
        if (
          msg.user_id !== user.id &&
          (safety.blockedUserIds.includes(msg.user_id) ||
            safety.mutedUserIds.includes(msg.user_id))
        ) {
          return false;
        }
        if (filterMode === 'media' && msg.media.length === 0) return false;
        if (filterMode === 'mine' && msg.user_id !== user.id) return false;
        if (!q) return true;
        const resolvedPublicName =
          msg.user_id === user.id
            ? displayName
            : membersMap?.[msg.user_id]?.display_name?.trim() || msg.author_name.trim();
        const author = msgIsAnon
          ? `${resolveAnonAuthorName(msg.user_id, msg.author_name)} anonymous`.toLowerCase()
          : resolvedPublicName.toLowerCase();
        return msg.body.toLowerCase().includes(q) || author.includes(q);
      })
      .slice()
      .sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
      );
  }, [
    messages,
    isAnonChat,
    filterMode,
    searchQuery,
    user.id,
    safety.blockedUserIds,
    safety.mutedUserIds,
  ]);

  const messagesById = useMemo(() => {
    const map = new Map<string, WorldChatMessage>();
    for (const m of messages) {
      map.set(m.id, m);
    }
    return map;
  }, [messages]);

  const draftDetectedUrls = useMemo(() => extractUniqueUrls(draftBody, 3), [draftBody]);
  const activeDraftPreviewUrls = useMemo(
    () => draftDetectedUrls.filter((u) => !dismissedPreviewUrls.includes(u)),
    [draftDetectedUrls, dismissedPreviewUrls],
  );
  const activeMention = useMemo(
    () => findMentionQuery(draftBody, composerCursor),
    [draftBody, composerCursor],
  );

  const resolveAnonAuthorName = (msgUserId: string, rawAuthorName: string): string => {
    const trimmed = rawAuthorName.trim();
    if (msgUserId === user.id) {
      const currentAnon = getStoredAnonNickname(user.id, user) || anonNickname;
      if (currentAnon) return currentAnon;
    }
    return trimmed && trimmed !== 'Anonymous' ? trimmed : 'Anonymous';
  };

  const galleryPhotos = useMemo<GalleryPhoto[]>(() => {
    const list: GalleryPhoto[] = [];
    for (const msg of filteredMessages) {
      if (msg.media.length === 0) continue;
      const isAnon = msg.is_anonymous || msg.author_name === 'Anonymous';
      const author = isAnon
        ? resolveAnonAuthorName(msg.user_id, msg.author_name)
        : msg.user_id === user.id
          ? displayName
          : membersMap?.[msg.user_id]?.display_name?.trim() ||
            msg.author_name.trim() ||
            'ONEWALL Member';
      for (const m of msg.media) {
        if (m.type === 'image') {
          list.push({
            url: m.url,
            name: m.name || 'Chat photo',
            author,
            createdAt: msg.created_at,
            messageId: msg.id,
          });
        }
      }
    }
    return list;
  }, [filteredMessages, user, displayName, anonNickname, membersMap]);

  useEffect(() => {
    if (!lightboxState) return;
    const handleLightboxKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxState(null);
        setLightboxZoomed(false);
      } else if (e.key === 'ArrowLeft') {
        setLightboxZoomed(false);
        setLightboxState((prev) =>
          prev && prev.items.length > 1
            ? {
                ...prev,
                index: (prev.index - 1 + prev.items.length) % prev.items.length,
              }
            : prev,
        );
      } else if (e.key === 'ArrowRight') {
        setLightboxZoomed(false);
        setLightboxState((prev) =>
          prev && prev.items.length > 1
            ? {
                ...prev,
                index: (prev.index + 1) % prev.items.length,
              }
            : prev,
        );
      }
    };
    window.addEventListener('keydown', handleLightboxKey);
    return () => window.removeEventListener('keydown', handleLightboxKey);
  }, [lightboxState]);

  const scrollToBottom = (behavior: ScrollBehavior = 'smooth') => {
    const container = scrollContainerRef.current;
    if (!container) return;
    if (behavior === 'auto') {
      container.scrollTop = container.scrollHeight;
    } else {
      container.scrollTo({
        top: container.scrollHeight,
        behavior,
      });
    }
    isAtBottomRef.current = true;
    setIsAtBottom(true);
  };

  const scrollMessageIntoContainer = (node: HTMLElement) => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const containerRect = container.getBoundingClientRect();
    const nodeRect = node.getBoundingClientRect();
    const targetTop =
      container.scrollTop +
      (nodeRect.top - containerRect.top) -
      container.clientHeight / 2 +
      nodeRect.height / 2;
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: 'smooth',
    });
  };

  useEffect(() => {
    if (!isLoading && filteredMessages.length > 0) {
      const raf = window.requestAnimationFrame(() => scrollToBottom('auto'));
      return () => window.cancelAnimationFrame(raf);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading, chatSpace]);

  useEffect(() => {
    if (messages.length > prevCountRef.current && (justSentRef.current || isAtBottomRef.current)) {
      justSentRef.current = false;
      window.requestAnimationFrame(() => scrollToBottom('smooth'));
    } else {
      justSentRef.current = false;
    }
    prevCountRef.current = messages.length;
  }, [messages.length]);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    let lastHeight = container.clientHeight;
    const observer = new ResizeObserver(() => {
      const nextHeight = container.clientHeight;
      if (
        (lastHeight === 0 && nextHeight > 0) ||
        (nextHeight > 0 && nextHeight !== lastHeight && isAtBottomRef.current)
      ) {
        container.scrollTop = container.scrollHeight;
      }
      lastHeight = nextHeight;
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!viewport.isMobile) return;
    if (isAtBottomRef.current) {
      const raf = window.requestAnimationFrame(() => scrollToBottom('auto'));
      return () => window.cancelAnimationFrame(raf);
    }
  }, [viewport.isMobile, viewport.visualHeight]);

  useEffect(() => {
    if (!selectedMessageId) return;
    const node = messageRefs.current.get(selectedMessageId);
    if (node) {
      scrollMessageIntoContainer(node);
      setHighlightedId(selectedMessageId);
      const timer = window.setTimeout(() => setHighlightedId(null), 1600);
      return () => window.clearTimeout(timer);
    }
  }, [selectedMessageId]);

  const handleScroll = () => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const distanceFromBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight;
    const atBottom = distanceFromBottom < 90;
    isAtBottomRef.current = atBottom;
    setIsAtBottom(atBottom);
  };

  const handleDraftChange = (value: string, cursorPos?: number | null) => {
    setDraftBody(value);
    if (typeof cursorPos === 'number') setComposerCursor(cursorPos);
    if (!value.trim() && dismissedPreviewUrls.length > 0) {
      setDismissedPreviewUrls([]);
    }
    const el = textareaRef.current;
    if (el) {
      el.style.height = 'auto';
      el.style.height = `${Math.min(el.scrollHeight, 108)}px`;
    }

    const now = Date.now();
    if (value.trim() && now - lastTypingEmitRef.current > 1800) {
      lastTypingEmitRef.current = now;
      typingControllerRef.current?.sendTyping(true);
    } else if (!value.trim()) {
      typingControllerRef.current?.sendTyping(false);
    }
  };

  const handleInsertEmoji = (emoji: string) => {
    const pos = composerCursor ?? draftBody.length;
    const next = `${draftBody.slice(0, pos)}${emoji}${draftBody.slice(pos)}`;
    handleDraftChange(next, pos + emoji.length);
    setShowEmojiPicker(false);
    textareaRef.current?.focus();
  };

  const stageSelectedFile = (file: File) => {
    if (!canUploadMedia) {
      setComposerError('Media uploads are currently disabled by Admin.');
      return;
    }
    const checked = validateFeedFile(file);
    if ('error' in checked) {
      setComposerError(checked.error);
      return;
    }
    if (checked.type !== 'image') {
      setComposerError('Please choose an image file for World Chat.');
      return;
    }
    setComposerError(null);
    setStagedImage((prev) => {
      if (prev?.previewUrl) {
        URL.revokeObjectURL(prev.previewUrl);
      }
      return {
        file,
        previewUrl: URL.createObjectURL(file),
      };
    });
  };

  const handlePickImage = (files: FileList | null) => {
    if (!canUploadMedia) {
      setComposerError('Media uploads are currently disabled by Admin.');
      return;
    }
    if (!files || files.length === 0) return;
    stageSelectedFile(files[0]);
  };

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const immediateFile = extractImmediateClipboardImageFile(e.clipboardData);
    if (immediateFile) {
      e.preventDefault();
      if (!canUploadMedia) {
        setComposerError('Media uploads are currently disabled by Admin.');
        return;
      }
      stageSelectedFile(immediateFile);
      return;
    }

    const copiedUrl = detectClipboardCopiedPictureUrl(e.clipboardData);
    if (copiedUrl) {
      e.preventDefault();
      if (!canUploadMedia) {
        setComposerError('Media uploads are currently disabled by Admin.');
        return;
      }
      void fetchCopiedPictureAsFile(copiedUrl.url, copiedUrl.name)
        .then((file) => {
          stageSelectedFile(file);
        })
        .catch((err) => {
          const message =
            err instanceof Error ? err.message : 'Could not paste copied picture.';
          setComposerError(message);
        });
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    if (!canUploadMedia) {
      setComposerError('Media uploads are currently disabled by Admin.');
      return;
    }
    const files = e.dataTransfer?.files;
    if (files && files.length > 0) {
      stageSelectedFile(files[0]);
    }
  };

  const handleSend = async (overrideText?: string) => {
    if (isSending) return;
    if (isChatLockedForUser) {
      const msg = readOnlyMode?.enabled
        ? readOnlyMode.message || 'Community is currently in read-only mode.'
        : requireVerifiedToPost && !isVerified
          ? 'Verified account required by Admin to send chat messages.'
          : 'World Chat posting is temporarily disabled by Admin.';
      setComposerError(msg);
      showToast({ type: 'warning', title: 'Chat locked', message: msg });
      return;
    }

    const isOverride = typeof overrideText === 'string';
    const rawBody = isOverride ? overrideText : draftBody;
    const clean = rawBody.trim();
    if (!clean && (!stagedImage || isOverride)) {
      setComposerError('Type a message or attach an image.');
      return;
    }

    if (!isOwner && clean.length > contentPolicies.maxChatLength) {
      const msg = `Message exceeds maximum length of ${contentPolicies.maxChatLength} characters (${clean.length}).`;
      setComposerError(msg);
      showToast({ type: 'warning', title: 'Message too long', message: msg });
      return;
    }

    if (!isOwner && contentPolicies.blockExternalLinks && clean && containsExternalUrl(clean)) {
      const msg = 'External links in World Chat are currently blocked by Admin.';
      setComposerError(msg);
      showToast({ type: 'warning', title: 'External links blocked', message: msg });
      return;
    }

    if (!isOwner && chatSlowModeSeconds > 0 && lastSentAtRef.current > 0) {
      const elapsedMs = Date.now() - lastSentAtRef.current;
      const cooldownMs = chatSlowModeSeconds * 1000;
      if (elapsedMs < cooldownMs) {
        const waitSec = Math.max(1, Math.ceil((cooldownMs - elapsedMs) / 1000));
        const msg = `Slow mode is active (${chatSlowModeSeconds}s). Please wait ${waitSec}s before sending.`;
        setComposerError(msg);
        showToast({ type: 'warning', title: 'Slow mode active', message: msg });
        return;
      }
    }

    if (!isOwner && clean && blockedWords.length > 0) {
      const blockedMatch = findBlockedWordMatch(clean, blockedWords);
      if (blockedMatch) {
        const msg = `Message blocked by community keyword filter ("${blockedMatch}").`;
        setComposerError(msg);
        showToast({ type: 'warning', title: 'Keyword blocked', message: msg });
        return;
      }
    }

    const rl = checkRateLimit(`worldchat:${user.id}`, 10, 15_000);
    if (!rl.allowed) {
      const msg = `Slow down slightly — please wait ${rl.waitSeconds}s before posting again.`;
      setComposerError(msg);
      showToast({ type: 'warning', title: 'Rate limit active', message: msg });
      return;
    }
    if (!contentPolicies.disableDuplicateSpamGuard && clean && checkDuplicateSpam(user.id, clean)) {
      const msg = 'Duplicate spam detected. Avoid repeating the exact same message.';
      setComposerError(msg);
      showToast({ type: 'warning', title: 'Spam protection', message: msg });
      return;
    }

    if (isAnonChat && !hasConfiguredAnonNickname(user.id, user)) {
      setAnonModalState({
        open: true,
        isFirstTime: !hasAnonNickname,
        enterAfterSave: true,
      });
      return;
    }

    setIsSending(true);
    setComposerError(null);
    typingControllerRef.current?.sendTyping(false);

    try {
      const useStagedMedia = Boolean(stagedImage) && !isOverride;
      const uploadedMedia =
        useStagedMedia && stagedImage
          ? await uploadFeedMediaFiles(user.id, [stagedImage.file])
          : [];

      const resolvedAnonName =
        getStoredAnonNickname(user.id, user) || anonNickname || 'Anonymous';
      const created = await sendWorldChatMessage({
        userId: user.id,
        authorName: isAnonChat ? resolvedAnonName : displayName,
        authorAvatar: isAnonChat ? '' : avatarUrl ?? '',
        authorIsOwner: isAnonChat ? false : isOwner,
        authorIsVerified: isAnonChat ? false : isVerified,
        isAnonymous: isAnonChat,
        body: rawBody,
        media: uploadedMedia,
        replyTo:
          !isOverride && replyTo
            ? { id: replyTo.id, author: replyTo.author, preview: replyTo.preview }
            : null,
      });
      lastSentAtRef.current = Date.now();

      if (!isOverride) {
        if (dismissedPreviewUrls.length > 0) {
          setSuppressedMsgPreviews((prev) => ({
            ...prev,
            [created.id]: dismissedPreviewUrls,
          }));
        }

        setDraftBody('');
        setDismissedPreviewUrls([]);
        setShowEmojiPicker(false);
        if (textareaRef.current) {
          textareaRef.current.style.height = 'auto';
        }
        if (stagedImage?.previewUrl) {
          URL.revokeObjectURL(stagedImage.previewUrl);
        }
        setStagedImage(null);
        setReplyTo(null);
      }
      justSentRef.current = true;
      onMessageSent(created);
      window.requestAnimationFrame(() => scrollToBottom('smooth'));
    } catch (error) {
      if (error instanceof ChatSetupError) {
        onServiceError(error);
      } else {
        const msg = error instanceof Error ? error.message : 'Failed to send message.';
        setComposerError(msg);
        showToast({ type: 'error', title: 'Failed to send', message: msg });
      }
    } finally {
      setIsSending(false);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !viewport.isMobile) {
      e.preventDefault();
      void handleSend();
    }
  };

  const handleDelete = async (msg: WorldChatMessage) => {
    if (deletingId) return;
    if (msg.user_id !== user.id && !isOwner) {
      setConfirmDeleteId(null);
      setComposerError('You can only delete your own chat messages.');
      return;
    }
    setDeletingId(msg.id);
    try {
      await deleteWorldChatMessage(msg, user.id, isOwner);
      onMessageDeleted(msg.id);
      setConfirmDeleteId(null);
      showToast({ type: 'info', title: 'Message deleted' });
    } catch (error) {
      if (error instanceof ChatSetupError) {
        onServiceError(error);
      } else {
        const msgText =
          error instanceof Error ? error.message : 'You can only delete your own chat messages.';
        setComposerError(msgText);
        showToast({ type: 'error', title: 'Delete failed', message: msgText });
      }
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(WORLD_CHAT_SETUP_SQL);
      setCopiedSql(true);
      window.setTimeout(() => setCopiedSql(false), 2000);
    } catch {
      setCopiedSql(false);
    }
  };

  if (setupReason !== null) {
    return (
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-8 flex items-center justify-center bg-transparent">
        <div className="max-w-xl w-full glass-modal rounded-2xl p-5 sm:p-8 space-y-5">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#881337] dark:text-rose-300 uppercase tracking-wider mb-2">
              <Globe2 className="w-4 h-4" aria-hidden="true" />
              <span>ONEWALL World Chat Setup</span>
            </div>
            <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#1C1014] dark:text-zinc-100 mb-1.5">
              {setupReason === 'permission_denied'
                ? 'Grant permissions for World Chat'
                : 'Enable ONEWALL World Chat in Supabase'}
            </h2>
            <p className="text-[15px] text-[#4A353C] dark:text-zinc-300 leading-relaxed">
              Run this SQL once in your Supabase SQL Editor to create{' '}
              <code className="font-mono text-xs glass-subtle px-1.5 py-0.5 rounded text-[#881337] dark:text-rose-300">
                public.world_chat_messages
              </code>
              , live Realtime sync, verification badges, and photo uploads.
            </p>
          </div>

          <div className="relative">
            <pre className="p-4 bg-[#240912] text-rose-50 text-xs font-mono rounded-xl overflow-x-auto leading-relaxed max-h-64 sm:max-h-72">
              {WORLD_CHAT_SETUP_SQL}
            </pre>
            <button
              type="button"
              onClick={handleCopySql}
              className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-rose-100 bg-[#4C0519] hover:bg-[#6D102A] rounded-lg transition-colors cursor-pointer"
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

          <button
            type="button"
            onClick={onRetrySetup}
            className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 rounded-lg transition-all cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>I ran the SQL — Retry</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
          setIsDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsDragOver(false);
        }
      }}
      onDrop={handleDrop}
      className="flex-1 min-h-0 flex flex-col overflow-hidden bg-transparent relative"
    >
      {isDragOver && (
        <div className="absolute inset-3 z-30 rounded-2xl border-2 border-dashed border-[#881337] bg-[#881337]/10 backdrop-blur-[2px] flex items-center justify-center pointer-events-none">
          <div className="px-5 py-3 rounded-xl glass-modal text-sm font-semibold text-[#881337] dark:text-rose-300 flex items-center gap-2">
            <ImagePlus className="w-4 h-4" aria-hidden="true" />
            <span>Drop photo to attach to World Chat</span>
          </div>
        </div>
      )}

      {/* Messenger-inspired Single-Row Header (Original Maroon/Rose Palette) */}
      <div
        className={`px-2 sm:px-4 min-h-[56px] pt-[max(0.25rem,env(safe-area-inset-top))] md:pt-0 pb-1 md:pb-0 border-b flex items-center justify-between gap-1.5 sm:gap-2 shrink-0 transition-colors ${
          isAnonChat
            ? 'bg-[#161221]/95 border-[#2C233F] text-white backdrop-blur-xl'
            : 'glass-bar border-black/[0.06] dark:border-white/[0.08]'
        }`}
      >
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1">
          {onBackToThreads && (
            <button
              type="button"
              onClick={onBackToThreads}
              aria-label="Back to chats"
              className={`md:hidden w-11 h-11 -ml-1 rounded-full flex items-center justify-center shrink-0 cursor-pointer ${
                isAnonChat
                  ? 'text-[#F6DF8D] hover:bg-white/10'
                  : 'text-[#881337] dark:text-rose-300 hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <ArrowLeft className="w-5 h-5" aria-hidden="true" />
            </button>
          )}
          {isAnonChat ? (
            <div className="relative w-9 h-9 shrink-0">
              <AnonymousPixelAvatar
                seedId={user.id}
                alt={anonNickname || 'Anonymous'}
                className="w-9 h-9 rounded-full border border-[#F6DF8D]/40 bg-[#1A102B]"
              />
              <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#161221]" />
            </div>
          ) : (
            <div className="relative w-9 h-9 rounded-full bg-gradient-to-br from-[#580B1F] via-[#881337] to-[#9F1239] text-white flex items-center justify-center shrink-0 shadow-xs">
              <Globe2 className="w-4.5 h-4.5" aria-hidden="true" />
              <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-[#FCF9FA] dark:ring-zinc-950" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h1
              className={`text-[15px] font-bold truncate leading-tight ${
                isAnonChat ? 'text-white' : 'text-[#1C1014] dark:text-zinc-100'
              }`}
            >
              {isAnonChat ? 'Anonymous World Chat' : 'World Chat'}
            </h1>
            <p
              className={`text-[11px] font-medium truncate leading-tight tabular-nums ${
                isAnonChat ? 'text-white/70' : 'text-[#5C434B] dark:text-zinc-400'
              }`}
            >
              {isAnonChat
                ? `${onlineCount} active · ${anonNickname || 'Anonymous'}`
                : `${onlineCount} active now`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          {canPostAnonymously && (
            <button
              type="button"
              onClick={() => switchChatSpace(isAnonChat ? 'public' : 'anonymous')}
              title={
                isAnonChat
                  ? 'Return to Public World Chat'
                  : 'Enter Anonymous World Chat'
              }
              aria-label={
                isAnonChat ? 'Exit Anonymous World Chat' : 'Enter Anonymous World Chat'
              }
              className={`h-11 sm:h-9 w-11 sm:w-auto sm:px-3 rounded-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold transition-all cursor-pointer ${
                isAnonChat
                  ? 'bg-[#2D141B] text-[#F6DF8D] border border-[#F6DF8D]/35 hover:bg-[#3A1A23]'
                  : 'glass-subtle text-[#5C434B] dark:text-zinc-200 hover:text-[#1C1014] dark:hover:text-white'
              }`}
            >
              {isAnonChat ? (
                <>
                  <Globe2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="hidden sm:inline">Public</span>
                </>
              ) : (
                <>
                  <EyeOff className="w-4 h-4 shrink-0 text-[#881337] dark:text-rose-300" aria-hidden="true" />
                  <span className="hidden sm:inline">Anonymous</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsSearchOpen((prev) => !prev)}
            title="Search & filter messages"
            aria-label="Search and filter messages"
            aria-expanded={isSearchOpen}
            className={`w-11 h-11 sm:w-9 sm:h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              isAnonChat
                ? isSearchOpen || searchQuery || filterMode !== 'all'
                  ? 'bg-white/15 text-[#F6DF8D]'
                  : 'text-white/80 hover:bg-white/10'
                : isSearchOpen || searchQuery || filterMode !== 'all'
                  ? 'bg-[#881337]/12 text-[#881337] dark:bg-rose-950/50 dark:text-rose-300'
                  : 'text-[#881337] dark:text-rose-300 hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <Search className="w-[18px] h-[18px]" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onOpenOnlineUsers}
            title={`${onlineCount} active online`}
            aria-label="View online members"
            className={`h-11 sm:h-9 px-2 sm:px-2.5 rounded-full inline-flex items-center gap-1 text-xs font-semibold transition-colors cursor-pointer ${
              isAnonChat
                ? 'hover:bg-white/10 text-white/90'
                : 'hover:bg-black/5 dark:hover:bg-white/10 text-[#881337] dark:text-rose-300'
            }`}
          >
            <Users className="w-[17px] h-[17px]" aria-hidden="true" />
            <span className="tabular-nums">{onlineCount}</span>
          </button>

          {!isVerified && !isOwner && !isAnonChat && (
            <button
              type="button"
              onClick={onOpenVerifyModal}
              title="Get Verified"
              aria-label="Get Verified"
              className="hidden sm:flex w-9 h-9 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[#881337] dark:text-rose-300 items-center justify-center cursor-pointer"
            >
              <BadgeCheck className="w-[18px] h-[18px]" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            title="Refresh"
            aria-label="Refresh chat"
            className={`w-11 h-11 sm:w-9 sm:h-9 rounded-full flex items-center justify-center cursor-pointer disabled:opacity-60 ${
              isAnonChat
                ? 'hover:bg-white/10 text-white/85'
                : 'hover:bg-black/5 dark:hover:bg-white/10 text-[#881337] dark:text-rose-300'
            }`}
          >
            <RefreshCw
              className={`w-[17px] h-[17px] ${isRefreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {/* Anonymous World Chat Mode Banner */}
      {isAnonChat && (
        <div className="px-3 sm:px-4 py-2 bg-[#161221]/90 border-b border-[#2C233F] text-white flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <AnonymousPixelAvatar
              seedId={user.id}
              alt={anonNickname || 'Anonymous'}
              className="w-7 h-7 rounded-lg border border-[#F6DF8D]/35 bg-[#1A102B]"
            />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#F6DF8D] truncate">
                Anonymous Mode · {anonNickname || 'Anonymous'}
              </p>
              <p className="text-[11px] text-white/65 truncate">
                Your real profile is hidden with a unique pixel avatar
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setAnonModalState({ open: true, isFirstTime: false })}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] font-semibold text-white cursor-pointer"
            >
              <Pencil className="w-3 h-3" aria-hidden="true" />
              <span>Edit Nickname</span>
            </button>
            <button
              type="button"
              onClick={() => switchChatSpace('public')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] rounded-xl bg-[#2D141B] hover:bg-[#3A1A23] border border-[#F6DF8D]/25 text-[11px] font-semibold text-[#F6DF8D] cursor-pointer"
            >
              <Globe2 className="w-3 h-3" aria-hidden="true" />
              <span>Public Chat</span>
            </button>
          </div>
        </div>
      )}

      {/* Collapsible Search & Filter Drawer */}
      <AnimatePresence>
        {isSearchOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden border-b border-black/[0.06] dark:border-white/[0.08] glass-bar shrink-0"
          >
            <div className="px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'media', label: 'Photos' },
                    { id: 'mine', label: 'Mine' },
                  ] as const
                ).map((tab) => {
                  const active = filterMode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => onFilterChange(tab.id)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-full transition-colors cursor-pointer ${
                        active
                          ? 'bg-gradient-to-r from-[#580B1F] to-[#881337] text-white'
                          : 'glass-subtle text-[#5C434B] dark:text-zinc-300 hover:text-[#1C1014]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {onSearchChange && (
                <div className="relative flex-1 min-w-[180px] sm:max-w-[260px]">
                  <Search
                    className="w-3.5 h-3.5 text-[#5C434B] dark:text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => onSearchChange(e.target.value)}
                    placeholder="Search in conversation..."
                    className="w-full pl-8 pr-3 py-1.5 min-h-[38px] text-[16px] md:text-xs glass-input border border-transparent focus:border-[#881337]/45 focus:outline-none rounded-full text-[#1C1014] dark:text-zinc-100 placeholder:text-[#5C434B] dark:placeholder:text-zinc-400"
                  />
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {errorBanner && (
        <div className="mx-3 mt-2 px-3.5 py-2 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-center gap-2 shrink-0">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{errorBanner}</span>
        </div>
      )}

      {/* Compact Clustered Chat Stream + Contained Latest Button */}
      <div
        className={`relative flex-1 min-h-0 flex flex-col overflow-hidden ${
          isAnonChat ? 'bg-transparent' : 'bg-[#FCF9FA] dark:bg-zinc-950 md:bg-transparent'
        }`}
      >
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain px-3 sm:px-5 py-3 bg-transparent"
      >
        {isLoading ? (
          <div className="h-full flex items-center justify-center">
            <div className="flex items-center gap-2.5 text-sm text-[#5C434B] dark:text-zinc-400">
              <Loader2 className="w-4 h-4 animate-spin text-[#881337] dark:text-rose-400" aria-hidden="true" />
              <span>Opening World Chat...</span>
            </div>
          </div>
        ) : filteredMessages.length === 0 ? (
          <div className="h-full flex items-center justify-center py-8">
            {isAnonChat ? (
              <div className="max-w-sm text-center space-y-2.5 bg-[#161221]/90 border border-[#2C233F] text-white rounded-2xl p-6 shadow-xl">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-[#2D141B] border border-[#F6DF8D]/35 flex items-center justify-center">
                  <AnonymousPixelAvatar
                    seedId={user.id}
                    alt={anonNickname || 'Anonymous'}
                    className="w-11 h-11 rounded-xl"
                  />
                </div>
                <h2 className="font-serif text-base font-bold text-white">
                  {!searchQuery && filterMode === 'all'
                    ? 'Welcome to Anonymous World Chat'
                    : 'No matching anonymous messages'}
                </h2>
                <p className="text-xs text-white/75 leading-relaxed">
                  {!searchQuery && filterMode === 'all'
                    ? `Say hello anonymously as ${anonNickname || 'Anonymous'}. Every member here appears with a unique pixel avatar.`
                    : 'Try clearing the filter or search keyword.'}
                </p>
              </div>
            ) : (
              <div className="max-w-sm text-center space-y-2 glass-surface rounded-2xl p-6">
                <div className="w-12 h-12 mx-auto rounded-full glass-subtle text-[#881337] dark:text-rose-300 flex items-center justify-center">
                  <MessageCircle className="w-5 h-5" aria-hidden="true" />
                </div>
                <h2 className="font-serif text-base font-bold text-[#1C1014] dark:text-zinc-100">
                  {!searchQuery && filterMode === 'all'
                    ? 'Welcome to World Chat'
                    : 'No matching messages'}
                </h2>
                <p className="text-xs text-[#5C434B] dark:text-zinc-400 leading-relaxed">
                  {!searchQuery && filterMode === 'all'
                    ? 'Say hello to everyone on ONEWALL right now.'
                    : 'Try clearing the filter or search keyword.'}
                </p>
              </div>
            )}
          </div>
        ) : (
          <div className="w-full flex flex-col">
            {filteredMessages.map((msg, index) => {
              const prev = index > 0 ? filteredMessages[index - 1] : null;
              const next = index < filteredMessages.length - 1 ? filteredMessages[index + 1] : null;
              const showDateDivider = !prev || getDateKey(prev.created_at) !== getDateKey(msg.created_at);
              const isOwn = msg.user_id === user.id;
              const isAnon = msg.is_anonymous || msg.author_name === 'Anonymous';

              const msgIsOwner = !isAnon && msg.author_is_owner;
              const msgIsDeveloper =
                !isAnon &&
                (Boolean(verificationMap[msg.user_id]?.is_developer) ||
                  Boolean(membersMap?.[msg.user_id]?.is_developer) ||
                  developerUserIds.includes(msg.user_id) ||
                  (isOwn && isDeveloper));
              const msgIsVerified =
                !isAnon &&
                (msg.author_is_verified ||
                  Boolean(verificationMap[msg.user_id]?.is_verified) ||
                  (isOwn && isVerified));

              const nextShowDateDivider =
                !next || getDateKey(msg.created_at) !== getDateKey(next.created_at);

              const getSenderGroupKey = (m: WorldChatMessage): string => {
                const mAnon = m.is_anonymous || m.author_name === 'Anonymous';
                if (mAnon) {
                  return `anon:${m.user_id}:${resolveAnonAuthorName(m.user_id, m.author_name)}`;
                }
                return m.user_id;
              };

              const groupMeta = getMessageGroupMeta({
                prevSenderId: prev ? getSenderGroupKey(prev) : null,
                currentSenderId: getSenderGroupKey(msg),
                nextSenderId: next ? getSenderGroupKey(next) : null,
                breakBefore: showDateDivider,
                breakAfter: nextShowDateDivider,
              });
              const { sameAsPrev, sameAsNext } = groupMeta;

              const shownName = isAnon
                ? resolveAnonAuthorName(msg.user_id, msg.author_name)
                : isOwn
                  ? displayName
                  : membersMap?.[msg.user_id]?.display_name?.trim() ||
                    msg.author_name.trim() ||
                    'Member';
              const shownAvatar = isAnon
                ? ''
                : isOwn
                  ? avatarUrl || ''
                  : membersMap?.[msg.user_id]?.avatar_url || msg.author_avatar || '';

              const isSenderOnline =
                !isAnon && (onlineUserIds.has(msg.user_id) || (isOwn && isPresenceConnected));

              const isHighlighted = highlightedId === msg.id;
              const isActionsExpanded =
                activeActionMsgId === msg.id ||
                confirmDeleteId === msg.id ||
                reactingMsgId === msg.id;

              const reactionSummary = getReactionSummary(msg.id);

              const bubbleRadiusClass = getMessengerBubbleRadiusClass(groupMeta.position, isOwn);

              const { sharedPost, remainingText } = parseSharedPostMessage(msg.body || '');
              const suppressedForMsg = suppressedMsgPreviews[msg.id] || [];
              const messageUrls = extractUniqueUrls(remainingText, 3).filter(
                (u) => !suppressedForMsg.includes(u),
              );

              const repliedMsg = msg.reply_to_id ? messagesById.get(msg.reply_to_id) : undefined;
              const repliedAnon = repliedMsg
                ? repliedMsg.is_anonymous || repliedMsg.author_name === 'Anonymous'
                : false;
              const targetAuthorName = repliedMsg
                ? repliedAnon
                  ? resolveAnonAuthorName(repliedMsg.user_id, repliedMsg.author_name)
                  : repliedMsg.user_id === user.id
                    ? displayName
                    : membersMap?.[repliedMsg.user_id]?.display_name?.trim() ||
                      repliedMsg.author_name.trim() ||
                      'Member'
                : msg.reply_to_author || 'Member';
              const isTargetSelf = repliedMsg ? repliedMsg.user_id === user.id : false;
              const isTargetSameSender = repliedMsg
                ? repliedMsg.user_id === msg.user_id && repliedAnon === isAnon
                : false;
              const replyHeaderLabel = msg.reply_to_id
                ? isOwn
                  ? isTargetSelf
                    ? 'You replied to yourself'
                    : `You replied to ${targetAuthorName}`
                  : isTargetSelf
                    ? `${shownName} replied to you`
                    : isTargetSameSender
                      ? `${shownName} replied to themselves`
                      : `${shownName} replied to ${targetAuthorName}`
                : '';
              const replyThumbnailUrl =
                repliedMsg?.media.find((m) => m.type === 'image')?.url ?? null;
              const swipeOffset = swipeReplyOffset?.id === msg.id ? swipeReplyOffset.offset : 0;

              const triggerReplyToMsg = () => {
                setReplyTo({
                  id: msg.id,
                  author: isOwn ? 'yourself' : shownName,
                  preview: sharedPost
                    ? `Shared post from ${sharedPost.author}`
                    : msg.body.trim() || 'Photo attachment',
                  thumbnailUrl: msg.media.find((m) => m.type === 'image')?.url ?? null,
                });
                window.requestAnimationFrame(() => textareaRef.current?.focus());
              };

              return (
                <div
                  key={msg.id}
                  data-group-position={groupMeta.position}
                  className={`w-full ${sameAsPrev ? 'mt-[2px]' : 'mt-3.5 first:mt-0'} ${
                    reactionSummary.totalCount > 0 ? 'mb-1.5' : ''
                  }`}
                  ref={(el) => {
                    if (el) {
                      messageRefs.current.set(msg.id, el);
                    } else {
                      messageRefs.current.delete(msg.id);
                    }
                  }}
                >
                  {showDateDivider && (
                    <div className="flex items-center justify-center my-2.5">
                      <span className="text-[11px] font-medium text-[#5C434B] dark:text-zinc-400 px-2.5 py-0.5 rounded-full glass-subtle">
                        {formatDateDivider(msg.created_at)}
                      </span>
                    </div>
                  )}

                  {/* Incoming cluster author header only once per cluster */}
                  {!isOwn && !sameAsPrev && (
                    <div className="flex items-center gap-1.5 pl-9 mb-0.5">
                      {isAnon ? (
                        <span className="text-[13px] font-semibold text-[#5C434B] dark:text-zinc-400">
                          {shownName}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onOpenProfile?.(msg.user_id)}
                          className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#5C434B] dark:text-zinc-300 hover:text-[#1C1014] dark:hover:text-white hover:underline cursor-pointer"
                        >
                          <span>{shownName}</span>
                        </button>
                      )}
                      {!isAnon && (
                        <UserBadges
                          isOwner={msgIsOwner}
                          isDeveloper={msgIsDeveloper}
                          isVerified={msgIsVerified}
                          compact
                        />
                      )}
                      {isAnon && isOwner && (
                        <button
                          type="button"
                          onClick={() => onOpenProfile?.(msg.user_id)}
                          className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-100 text-[11px] font-mono font-semibold text-amber-950 cursor-pointer"
                        >
                          Admin: {membersMap?.[msg.user_id]?.display_name || `User ${msg.user_id.slice(0, 6)}`}
                        </button>
                      )}
                      <span className="text-[12px] text-[#7A626A] dark:text-zinc-500 tabular-nums">
                        · {formatMessageTime(msg.created_at)}
                      </span>
                    </div>
                  )}

                  <div
                    onTouchStart={(e) => {
                      const touch = e.touches[0];
                      if (!touch) return;
                      swipeTrackingRef.current = {
                        id: msg.id,
                        startX: touch.clientX,
                        startY: touch.clientY,
                        isOwn,
                        lockedAxis: null,
                        offset: 0,
                      };
                    }}
                    onTouchMove={(e) => {
                      const tracker = swipeTrackingRef.current;
                      const touch = e.touches[0];
                      if (!tracker || tracker.id !== msg.id || !touch) return;
                      const dx = touch.clientX - tracker.startX;
                      const dy = touch.clientY - tracker.startY;
                      if (!tracker.lockedAxis) {
                        if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
                          tracker.lockedAxis = 'vertical';
                          return;
                        }
                        if (Math.abs(dx) > 10) {
                          tracker.lockedAxis = 'horizontal';
                        } else {
                          return;
                        }
                      }
                      if (tracker.lockedAxis === 'horizontal') {
                        const rawOffset = tracker.isOwn
                          ? Math.min(0, Math.max(-56, dx))
                          : Math.max(0, Math.min(56, dx));
                        tracker.offset = rawOffset;
                        if (Math.abs(rawOffset) > 6 && longPressTimerRef.current) {
                          window.clearTimeout(longPressTimerRef.current);
                          longPressTimerRef.current = null;
                        }
                        setSwipeReplyOffset(
                          Math.abs(rawOffset) > 4 ? { id: msg.id, offset: rawOffset } : null,
                        );
                      }
                    }}
                    onTouchEnd={() => {
                      const tracker = swipeTrackingRef.current;
                      if (tracker && tracker.id === msg.id) {
                        if (Math.abs(tracker.offset) >= 38) {
                          suppressNextBubbleClickRef.current = true;
                          if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
                            navigator.vibrate(10);
                          }
                          triggerReplyToMsg();
                        }
                        swipeTrackingRef.current = null;
                        setSwipeReplyOffset(null);
                      }
                    }}
                    onTouchCancel={() => {
                      swipeTrackingRef.current = null;
                      setSwipeReplyOffset(null);
                    }}
                    style={
                      swipeOffset !== 0
                        ? { transform: `translateX(${swipeOffset}px)`, transition: 'none' }
                        : { transition: 'transform 180ms ease-out' }
                    }
                    className={`group relative w-full flex items-end gap-2 ${
                      isOwn ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    {swipeOffset !== 0 && (
                      <div
                        aria-hidden="true"
                        className={`absolute top-1/2 -translate-y-1/2 w-7 h-7 rounded-full flex items-center justify-center transition-colors ${
                          Math.abs(swipeOffset) >= 38
                            ? 'bg-[#881337] text-white'
                            : 'glass-subtle text-[#5C434B] dark:text-zinc-300'
                        } ${isOwn ? '-right-9' : '-left-9'}`}
                      >
                        <CornerUpLeft className="w-3.5 h-3.5" />
                      </div>
                    )}
                    {/* Incoming Avatar on LAST message of cluster */}
                    {!isOwn && (
                      <div className="w-7 shrink-0 flex items-end">
                        {!sameAsNext ? (
                          isAnon ? (
                            <AnonymousPixelAvatar
                              seedId={msg.user_id || msg.id}
                              alt={shownName}
                              className="w-7 h-7 rounded-full border border-[#F6DF8D]/35 bg-[#1A102B]"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => onOpenProfile?.(msg.user_id)}
                              title={shownName}
                              className="relative rounded-full cursor-pointer"
                            >
                              <UserAvatar
                                src={shownAvatar}
                                name={shownName}
                                className="w-7 h-7 border border-[#DEC7CE] dark:border-zinc-700"
                                initialsClassName="text-[10px] font-bold"
                              />
                              {isSenderOnline && (
                                <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-[#FCF9FA] dark:ring-zinc-950" />
                              )}
                            </button>
                          )
                        ) : null}
                      </div>
                    )}

                    {/* Inline Hover/Tap Actions LEFT of own bubble */}
                    {isOwn && (
                      <div
                        className={`${
                          isActionsExpanded
                            ? 'flex opacity-100'
                            : 'hidden sm:flex opacity-0 group-hover:opacity-100 focus-within:opacity-100'
                        } items-center gap-1 transition-opacity shrink-0`}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setInspectingReactionsMsgId(null);
                            setReactingMsgId((prev) => (prev === msg.id ? null : msg.id));
                          }}
                          title="React"
                          aria-label="React to message"
                          className={`w-7 h-7 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                            reactingMsgId === msg.id
                              ? 'bg-[#881337] text-white'
                              : 'hover:bg-black/5 dark:hover:bg-white/10 text-[#5C434B] dark:text-zinc-400'
                          }`}
                        >
                          <Smile className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={triggerReplyToMsg}
                          title="Reply"
                          aria-label="Reply"
                          className="w-7 h-7 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[#5C434B] dark:text-zinc-400 flex items-center justify-center cursor-pointer"
                        >
                          <CornerUpLeft className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        {confirmDeleteId === msg.id ? (
                          <span className="inline-flex items-center gap-1 glass-modal rounded-full px-2 py-0.5">
                            <button
                              type="button"
                              onClick={() => void handleDelete(msg)}
                              disabled={deletingId === msg.id}
                              className="text-[11px] font-semibold text-red-600 dark:text-red-400 cursor-pointer"
                            >
                              {deletingId === msg.id ? '...' : 'Delete'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="text-[11px] text-[#5C434B] dark:text-zinc-400 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(msg.id)}
                            title="Delete"
                            aria-label="Delete"
                            className="w-7 h-7 rounded-full hover:bg-red-50 dark:hover:bg-red-950/40 text-[#5C434B] dark:text-zinc-400 hover:text-red-600 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    )}

                    {/* Compact Clustered Bubble + Messenger Stacked Reply & Reaction Picker */}
                    <div
                      className={`relative flex flex-col min-w-0 max-w-[82%] sm:max-w-[68%] ${
                        isOwn ? 'items-end' : 'items-start'
                      }`}
                    >
                      {msg.reply_to_id && (
                        <MessengerReplyThread
                          isOwn={isOwn}
                          label={replyHeaderLabel}
                          previewText={msg.reply_to_preview || 'Photo attachment'}
                          mediaThumbnailUrl={replyThumbnailUrl}
                          onJumpToOriginal={() => {
                            const target = msg.reply_to_id
                              ? messageRefs.current.get(msg.reply_to_id)
                              : null;
                            if (target && msg.reply_to_id) {
                              scrollMessageIntoContainer(target);
                              setHighlightedId(msg.reply_to_id);
                              window.setTimeout(() => setHighlightedId(null), 1500);
                            }
                          }}
                        />
                      )}

                      <AnimatePresence>
                        {reactingMsgId === msg.id && (
                          <MessageReactionPicker
                            isOwn={isOwn}
                            viewerEmoji={reactionSummary.viewerEmoji}
                            openDownward={index === 0}
                            onSelectEmoji={(emoji) => toggleReaction(msg.id, emoji)}
                            onClose={() => setReactingMsgId(null)}
                          />
                        )}
                      </AnimatePresence>

                      <div
                        onTouchStart={(e) => {
                          const touch = e.touches[0];
                          if (!touch) return;
                          touchStartPosRef.current = { x: touch.clientX, y: touch.clientY };
                          if (longPressTimerRef.current) {
                            window.clearTimeout(longPressTimerRef.current);
                          }
                          longPressTimerRef.current = window.setTimeout(() => {
                            suppressNextBubbleClickRef.current = true;
                            setInspectingReactionsMsgId(null);
                            setActiveActionMsgId(msg.id);
                            setReactingMsgId(msg.id);
                            if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
                              navigator.vibrate(10);
                            }
                          }, 420);
                        }}
                        onTouchMove={(e) => {
                          const touch = e.touches[0];
                          const start = touchStartPosRef.current;
                          if (!touch || !start || !longPressTimerRef.current) return;
                          if (
                            Math.abs(touch.clientX - start.x) > 10 ||
                            Math.abs(touch.clientY - start.y) > 10
                          ) {
                            window.clearTimeout(longPressTimerRef.current);
                            longPressTimerRef.current = null;
                          }
                        }}
                        onTouchEnd={() => {
                          if (longPressTimerRef.current) {
                            window.clearTimeout(longPressTimerRef.current);
                            longPressTimerRef.current = null;
                          }
                        }}
                        onTouchCancel={() => {
                          if (longPressTimerRef.current) {
                            window.clearTimeout(longPressTimerRef.current);
                            longPressTimerRef.current = null;
                          }
                        }}
                        onClick={() => {
                          if (suppressNextBubbleClickRef.current) {
                            suppressNextBubbleClickRef.current = false;
                            return;
                          }
                          setReactingMsgId(null);
                          setInspectingReactionsMsgId(null);
                          setActiveActionMsgId((prev) => (prev === msg.id ? null : msg.id));
                        }}
                        style={{
                          WebkitTouchCallout: 'none',
                          WebkitUserSelect: 'none',
                          userSelect: 'none',
                        }}
                        title={formatMessageTime(msg.created_at)}
                        className={`relative z-10 w-fit max-w-full min-w-0 select-none ${bubbleRadiusClass} ${
                          sharedPost && !remainingText && msg.media.length === 0
                            ? 'p-1.5 bg-transparent'
                            : isOwn
                              ? isAnon
                                ? 'px-3.5 py-2 bg-[#2D141B] text-white border border-[#F6DF8D]/25'
                                : 'px-3.5 py-2 bg-gradient-to-br from-[#6B0F2B] via-[#881337] to-[#9F1239] text-white shadow-xs'
                              : 'px-3.5 py-2 glass-surface text-[#1C1014] dark:text-zinc-100'
                        } text-[15px] leading-[1.42] space-y-2 transition-all ${
                          isHighlighted
                            ? isAnon
                              ? 'ring-2 ring-[#F6DF8D] ring-offset-2'
                              : 'ring-2 ring-[#881337] ring-offset-2'
                            : ''
                        }`}
                      >

                      {sharedPost && (
                        <SharedPostCard
                          post={sharedPost}
                          onOpenPost={onOpenFeedPost}
                          isOwnBubble={isOwn}
                        />
                      )}

                      {msg.media.length > 0 && (
                        <div className="space-y-1.5">
                          {msg.media.map((m, idx) => (
                            <ChatImageAttachment
                              key={`${m.url}-${idx}`}
                              url={m.url}
                              name={m.name || 'Chat photo'}
                              isOwn={isOwn}
                              onOpenFullScreen={() => {
                                const foundIndex = galleryPhotos.findIndex(
                                  (p) => p.url === m.url && p.messageId === msg.id,
                                );
                                setLightboxZoomed(false);
                                setLightboxState({
                                  items:
                                    galleryPhotos.length > 0
                                      ? galleryPhotos
                                      : [
                                          {
                                            url: m.url,
                                            name: m.name || 'Chat photo',
                                            author: shownName,
                                            createdAt: msg.created_at,
                                            messageId: msg.id,
                                          },
                                        ],
                                  index: foundIndex >= 0 ? foundIndex : 0,
                                });
                              }}
                            />
                          ))}
                        </div>
                      )}

                      {remainingText && (
                        <ExpandableText
                          text={remainingText}
                          maxChars={260}
                          maxLines={5}
                          membersMap={membersMap}
                          onOpenProfile={onOpenProfile}
                          isOwnBubble={isOwn}
                          buttonClassName={
                            isOwn
                              ? 'font-semibold text-white/95 underline decoration-white/60 hover:text-white cursor-pointer'
                              : undefined
                          }
                        />
                      )}

                      {showLinkPreviews && messageUrls.length > 0 && (
                        <div className="space-y-1.5 pt-0.5" onClick={(e) => e.stopPropagation()}>
                          {messageUrls.map((url) => (
                            <LinkPreviewCard
                              key={url}
                              url={url}
                              compact
                              darkSurface={isOwn}
                              membersMap={membersMap}
                              onOpenProfile={onOpenProfile}
                            />
                          ))}
                        </div>
                      )}
                      </div>

                      <MessageReactionPills
                        summary={reactionSummary}
                        currentUserId={user.id}
                        isOwn={isOwn}
                        isInspecting={inspectingReactionsMsgId === msg.id}
                        onToggleInspect={() => {
                          setReactingMsgId(null);
                          setInspectingReactionsMsgId((prev) =>
                            prev === msg.id ? null : msg.id,
                          );
                        }}
                        onToggleEmoji={(emoji) => toggleReaction(msg.id, emoji)}
                        onOpenPicker={() => {
                          setInspectingReactionsMsgId(null);
                          setReactingMsgId(msg.id);
                        }}
                        onCloseInspect={() => setInspectingReactionsMsgId(null)}
                      />
                    </div>

                    {/* Inline Hover/Tap Actions RIGHT of incoming bubble */}
                    {!isOwn && (
                      <div
                        className={`${
                          isActionsExpanded
                            ? 'flex opacity-100'
                            : 'hidden sm:flex opacity-0 group-hover:opacity-100 focus-within:opacity-100'
                        } items-center gap-1 transition-opacity shrink-0`}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setInspectingReactionsMsgId(null);
                            setReactingMsgId((prev) => (prev === msg.id ? null : msg.id));
                          }}
                          title="React"
                          aria-label="React to message"
                          className={`w-7 h-7 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                            reactingMsgId === msg.id
                              ? 'bg-[#881337] text-white'
                              : 'hover:bg-black/5 dark:hover:bg-white/10 text-[#5C434B] dark:text-zinc-400'
                          }`}
                        >
                          <Smile className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={triggerReplyToMsg}
                          title="Reply"
                          aria-label="Reply"
                          className="w-7 h-7 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[#5C434B] dark:text-zinc-400 flex items-center justify-center cursor-pointer"
                        >
                          <CornerUpLeft className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        {!isAnon && (
                          <button
                            type="button"
                            onClick={() => {
                              const muted = toggleMuteUser(msg.user_id);
                              showToast({
                                type: 'info',
                                title: muted ? `Muted ${shownName}` : `Unmuted ${shownName}`,
                              });
                            }}
                            title={`Mute ${shownName}`}
                            aria-label={`Mute ${shownName}`}
                            className="w-7 h-7 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[#5C434B] dark:text-zinc-400 flex items-center justify-center cursor-pointer"
                          >
                            <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setReportTarget({
                              targetType: 'message',
                              targetId: msg.id,
                              targetAuthorId: msg.user_id,
                              targetAuthorName: shownName,
                              targetExcerpt: remainingText || msg.body || 'Attachment',
                            })
                          }
                          title="Report message"
                          aria-label="Report message"
                          className="w-7 h-7 rounded-full hover:bg-red-50 dark:hover:bg-red-950/40 text-[#5C434B] dark:text-zinc-400 hover:text-red-600 flex items-center justify-center cursor-pointer"
                        >
                          <Flag className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        {isOwner &&
                          (confirmDeleteId === msg.id ? (
                            <span className="inline-flex items-center gap-1 glass-modal rounded-full px-2 py-0.5">
                              <button
                                type="button"
                                onClick={() => void handleDelete(msg)}
                                disabled={deletingId === msg.id}
                                className="text-[11px] font-semibold text-red-600 cursor-pointer"
                              >
                                {deletingId === msg.id ? '...' : 'Delete'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="text-[11px] text-[#5C434B] dark:text-zinc-400 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(msg.id)}
                              title="Delete"
                              aria-label="Delete"
                              className="w-7 h-7 rounded-full hover:bg-red-50 dark:hover:bg-red-950/40 text-[#5C434B] dark:text-zinc-400 hover:text-red-600 flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          ))}
                      </div>
                    )}
                  </div>

                  {/* Subtle timestamp at end of own message cluster or when tapped */}
                  {((isOwn && !sameAsNext) || isActionsExpanded) && (
                    <div
                      className={`text-[12px] text-[#7A626A] dark:text-zinc-500 tabular-nums mt-0.5 ${
                        isOwn ? 'text-right pr-1' : 'pl-9'
                      }`}
                    >
                      {isAnon && isOwn ? `${shownName} · ` : ''}
                      {formatMessageTime(msg.created_at)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Floating Jump-to-Latest Button (contained above composer) */}
      <AnimatePresence>
        {!isAtBottom && filteredMessages.length > 0 && (
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            onClick={() => scrollToBottom('smooth')}
            className="absolute right-3 bottom-3 z-20 inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-semibold text-[#881337] dark:text-rose-300 glass-modal rounded-full cursor-pointer"
          >
            <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Latest</span>
          </motion.button>
        )}
      </AnimatePresence>
      </div>

      {/* Typing Indicator Strip */}
      <AnimatePresence>
        {typingUsers.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            className={`px-4 py-1.5 border-t border-black/[0.06] dark:border-white/[0.08] text-[12px] flex items-center gap-2 shrink-0 ${
              isAnonChat
                ? 'bg-[#161221]/95 text-white/75'
                : 'glass-bar text-[#5C434B] dark:text-zinc-400'
            }`}
          >
            <span className="inline-flex items-center gap-0.5" aria-hidden="true">
              <span
                className={`w-1.5 h-1.5 rounded-full animate-bounce [animation-delay:-0.2s] ${
                  isAnonChat ? 'bg-[#F6DF8D]' : 'bg-[#881337] dark:bg-rose-400'
                }`}
              />
              <span
                className={`w-1.5 h-1.5 rounded-full animate-bounce [animation-delay:-0.1s] ${
                  isAnonChat ? 'bg-[#F6DF8D]' : 'bg-[#881337] dark:bg-rose-400'
                }`}
              />
              <span
                className={`w-1.5 h-1.5 rounded-full animate-bounce ${
                  isAnonChat ? 'bg-[#F6DF8D]' : 'bg-[#881337] dark:bg-rose-400'
                }`}
              />
            </span>
            <span className="truncate">
              {typingUsers.length === 1
                ? `${typingUsers[0].displayName} is typing...`
                : typingUsers.length === 2
                  ? `${typingUsers[0].displayName} and ${typingUsers[1].displayName} are typing...`
                  : `${typingUsers.length} people are typing...`}
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bottom Composer with Emoji Picker, Link Previews & Mentions */}
      <div
        className={`px-2 sm:px-3.5 pt-2 ${
          viewport.isKeyboardOpen ? 'pb-2' : 'pb-[max(0.5rem,env(safe-area-inset-bottom))]'
        } ${
          isAnonChat
            ? 'bg-[#161221]/95 border-[#2C233F]'
            : 'glass-bar border-black/[0.06] dark:border-white/[0.08]'
        } border-t shrink-0`}
      >
        <div className="w-full space-y-1.5 relative">
          {activeMention && (
            <MentionSuggestionsPopover
              query={activeMention.query}
              membersMap={membersMap}
              excludeUserId={user.id}
              onSelect={(_member, handle) => {
                const { nextText, nextCursor } = insertMentionToken(
                  draftBody,
                  activeMention,
                  handle,
                );
                handleDraftChange(nextText, nextCursor);
                window.requestAnimationFrame(() => {
                  textareaRef.current?.focus();
                  textareaRef.current?.setSelectionRange(nextCursor, nextCursor);
                });
              }}
            />
          )}

          {showEmojiPicker && (
            <div className="flex flex-wrap items-center gap-1 p-2 glass-subtle rounded-xl">
              {WORLD_CHAT_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => handleInsertEmoji(emoji)}
                  className="w-8 h-8 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-lg flex items-center justify-center cursor-pointer"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}

          {replyTo && (
            <MessengerReplyComposerBar
              authorLabel={replyTo.author}
              previewText={replyTo.preview}
              mediaThumbnailUrl={replyTo.thumbnailUrl}
              onCancel={() => setReplyTo(null)}
            />
          )}

          {showLinkPreviews && activeDraftPreviewUrls.length > 0 && (
            <div className="space-y-1.5">
              {activeDraftPreviewUrls.map((url) => (
                <LinkPreviewCard
                  key={url}
                  url={url}
                  compact
                  membersMap={membersMap}
                  onOpenProfile={onOpenProfile}
                  onDismiss={(u) =>
                    setDismissedPreviewUrls((prev) =>
                      prev.includes(u) ? prev : [...prev, u],
                    )
                  }
                />
              ))}
            </div>
          )}

          {stagedImage && (
            <div className="inline-flex items-center gap-2.5 p-1.5 pr-2.5 glass-subtle rounded-xl max-w-full">
              <img
                src={stagedImage.previewUrl}
                alt="Attachment preview"
                className="w-12 h-12 rounded-lg object-cover"
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#1C1014] dark:text-zinc-100">
                  Photo attached
                </p>
                <p className="text-[11px] font-mono text-[#5C434B] dark:text-zinc-400">
                  {formatFileSize(stagedImage.file.size)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(stagedImage.previewUrl);
                  setStagedImage(null);
                }}
                aria-label="Remove attachment"
                className="w-7 h-7 flex items-center justify-center rounded-full text-[#5C434B] dark:text-zinc-400 hover:text-red-600 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {(isChatLockedForUser || (!isOwner && chatSlowModeSeconds > 0)) && (
            <div className="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/70 text-[11px] font-medium text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
              <span>
                {isChatLockedForUser
                  ? readOnlyMode?.enabled
                    ? readOnlyMode.message || 'Community is currently in read-only mode.'
                    : requireVerifiedToPost && !isVerified
                      ? 'Verified account required by Admin to send chat messages.'
                      : 'World Chat posting is temporarily disabled by Admin.'
                  : `Slow mode active: 1 message every ${chatSlowModeSeconds}s.`}
              </span>
            </div>
          )}

          {composerError && (
            <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-1">
              {composerError}
            </p>
          )}

          <div className="flex items-end gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                handlePickImage(e.target.files);
                e.target.value = '';
              }}
            />

            {canUploadMedia && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isSending || isChatLockedForUser}
                title="Attach image"
                aria-label="Attach image"
                className={`h-11 w-11 md:h-10 md:w-10 flex items-center justify-center rounded-full transition-colors shrink-0 cursor-pointer disabled:opacity-60 ${
                  isAnonChat
                    ? 'hover:bg-white/10 text-[#F6DF8D]'
                    : 'hover:bg-black/5 dark:hover:bg-white/10 text-[#881337] dark:text-rose-300'
                }`}
              >
                <ImagePlus className="w-5 h-5" aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowEmojiPicker((prev) => !prev)}
              disabled={isChatLockedForUser}
              aria-label="Toggle emoji picker"
              aria-expanded={showEmojiPicker}
              className={`h-11 w-11 md:h-10 md:w-10 flex items-center justify-center rounded-full shrink-0 cursor-pointer disabled:opacity-60 ${
                isAnonChat
                  ? showEmojiPicker
                    ? 'bg-white/15 text-[#F6DF8D]'
                    : 'hover:bg-white/10 text-[#F6DF8D]'
                  : showEmojiPicker
                    ? 'bg-[#881337]/12 text-[#881337] dark:bg-rose-950/50 dark:text-rose-300'
                    : 'hover:bg-black/5 dark:hover:bg-white/10 text-[#881337] dark:text-rose-300'
              }`}
            >
              <Smile className="w-5 h-5" aria-hidden="true" />
            </button>

            <textarea
              ref={textareaRef}
              rows={1}
              value={draftBody}
              disabled={isChatLockedForUser}
              onFocus={() => {
                if ((viewport.isMobile || viewport.isTouchDevice) && typeof window !== 'undefined') {
                  window.setTimeout(() => {
                    window.scrollTo(0, 0);
                    if (isAtBottomRef.current) scrollToBottom('auto');
                  }, 60);
                  window.setTimeout(() => {
                    window.scrollTo(0, 0);
                    if (isAtBottomRef.current) scrollToBottom('auto');
                  }, 240);
                }
              }}
              onChange={(e) => handleDraftChange(e.target.value, e.target.selectionStart)}
              onClick={(e) => setComposerCursor(e.currentTarget.selectionStart)}
              onKeyUp={(e) => setComposerCursor(e.currentTarget.selectionStart)}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              placeholder={
                isChatLockedForUser
                  ? 'Chat locked by Admin'
                  : isAnonChat
                    ? `Aa (${anonNickname || 'Anonymous'})`
                    : 'Aa'
              }
              aria-label={isAnonChat ? 'Message Anonymous World Chat' : 'Message World Chat'}
              className={`flex-1 min-w-0 min-h-[44px] md:min-h-[40px] max-h-[112px] leading-[1.38] resize-none px-4 py-2.5 text-[16px] md:text-[15px] rounded-[22px] focus:outline-none disabled:opacity-60 ${
                isAnonChat
                  ? 'bg-[#251E36] border border-white/10 focus:border-[#F6DF8D]/40 text-white placeholder:text-white/50'
                  : 'glass-input border border-transparent focus:border-[#881337]/45 text-[#1C1014] dark:text-zinc-100 placeholder:text-[#5C434B] dark:placeholder:text-zinc-400'
              }`}
            />

            {draftBody.trim() || stagedImage ? (
              <motion.button
                type="button"
                onClick={() => void handleSend()}
                disabled={isSending || isChatLockedForUser}
                whileTap={{ scale: 0.94 }}
                aria-label="Send message"
                className={`h-11 w-11 md:h-10 md:w-10 inline-flex items-center justify-center rounded-full transition-colors shrink-0 cursor-pointer disabled:opacity-40 ${
                  isAnonChat
                    ? 'bg-[#2D141B] hover:bg-[#3A1A23] text-[#F6DF8D] border border-[#F6DF8D]/35'
                    : 'bg-[#881337] hover:bg-[#6B0F2B] text-white'
                }`}
              >
                {isSending ? (
                  <Loader2 className="w-4.5 h-4.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="w-4.5 h-4.5" aria-hidden="true" />
                )}
              </motion.button>
            ) : (
              <motion.button
                type="button"
                onClick={() => void handleSend('👍')}
                disabled={isSending || isChatLockedForUser}
                whileTap={{ scale: 0.94 }}
                aria-label="Send thumbs up"
                title="Send like"
                className={`h-11 w-11 md:h-10 md:w-10 inline-flex items-center justify-center rounded-full transition-colors shrink-0 cursor-pointer disabled:opacity-40 ${
                  isAnonChat
                    ? 'hover:bg-white/10 text-[#F6DF8D]'
                    : 'hover:bg-black/5 dark:hover:bg-white/10 text-[#881337] dark:text-rose-300'
                }`}
              >
                {isSending ? (
                  <Loader2 className="w-4.5 h-4.5 animate-spin" aria-hidden="true" />
                ) : (
                  <ThumbsUp className="w-5 h-5" aria-hidden="true" />
                )}
              </motion.button>
            )}
          </div>
        </div>
      </div>

      {/* Report Modal */}
      <ReportModal
        target={reportTarget}
        reporterId={user.id}
        reporterName={isAnonChat ? anonNickname || 'Anonymous' : displayName}
        onClose={() => setReportTarget(null)}
      />

      {/* First-Time / Edit Anonymous Nickname Prompt */}
      <AnonymousNicknameModal
        isOpen={Boolean(anonModalState?.open)}
        userId={user.id}
        initialNickname={anonNickname}
        isFirstTime={Boolean(anonModalState?.isFirstTime)}
        blockedWords={isOwner ? [] : blockedWords}
        onClose={() => setAnonModalState(null)}
        onSaved={(savedNick) => {
          const shouldEnter = Boolean(anonModalState?.enterAfterSave);
          setAnonModalState(null);
          showToast({
            type: 'success',
            title: `Anonymous persona set to ${savedNick}`,
          });
          if (shouldEnter) {
            typingControllerRef.current?.sendTyping(false);
            setTypingUsers([]);
            setReplyTo(null);
            setChatSpace('anonymous');
          }
        }}
      />

      {/* Full-Screen Gallery Lightbox Viewer */}
      <AnimatePresence>
        {lightboxState && lightboxState.items[lightboxState.index] && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              setLightboxState(null);
              setLightboxZoomed(false);
            }}
            className="fixed inset-0 z-50 bg-black/92 backdrop-blur-md flex flex-col"
            role="dialog"
            aria-modal="true"
            aria-label="Full screen image viewer"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="px-4 sm:px-6 py-3 flex items-center justify-between gap-3 bg-black/50 border-b border-white/10 text-white shrink-0"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">
                  {lightboxState.items[lightboxState.index].author}
                </p>
                <p className="text-xs font-mono text-white/70 truncate">
                  Photo · {formatMessageTime(lightboxState.items[lightboxState.index].createdAt)}
                  {lightboxState.items.length > 1
                    ? ` · ${lightboxState.index + 1} / ${lightboxState.items.length}`
                    : ''}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const current = lightboxState.items[lightboxState.index];
                    if (!current) return;
                    void copyPictureToClipboard(current.url, current.name).then((res) => {
                      if (res.ok) {
                        setCopiedLightbox(true);
                        window.setTimeout(() => setCopiedLightbox(false), 1800);
                        showToast({
                          type: 'success',
                          title: 'Picture copied',
                          message: 'Paste it into any chat to send.',
                        });
                      }
                    });
                  }}
                  aria-label="Copy picture"
                  className="px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedLightbox ? (
                    <Check className="w-4 h-4 text-emerald-300" aria-hidden="true" />
                  ) : (
                    <Copy className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>{copiedLightbox ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLightboxZoomed((z) => !z)}
                  aria-label={lightboxZoomed ? 'Zoom out' : 'Zoom in'}
                  className="p-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                >
                  {lightboxZoomed ? (
                    <ZoomOut className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <ZoomIn className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
                <a
                  href={lightboxState.items[lightboxState.index].url}
                  download={lightboxState.items[lightboxState.index].name || 'onewall-photo'}
                  aria-label="Download image"
                  className="p-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                </a>
                <a
                  href={lightboxState.items[lightboxState.index].url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Open original image"
                  className="p-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"
                >
                  <ExternalLink className="w-4 h-4" aria-hidden="true" />
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setLightboxState(null);
                    setLightboxZoomed(false);
                  }}
                  aria-label="Close full-screen viewer"
                  className="p-2.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 relative flex items-center justify-center p-4 overflow-auto">
              {lightboxState.items.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setLightboxZoomed(false);
                    setLightboxState((prev) =>
                      prev
                        ? {
                            ...prev,
                            index: (prev.index - 1 + prev.items.length) % prev.items.length,
                          }
                        : null,
                    );
                  }}
                  aria-label="Previous image"
                  className="fixed left-3 sm:left-5 top-1/2 -translate-y-1/2 z-10 p-3 rounded-full bg-black/60 hover:bg-black/80 border border-white/15 text-white cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" aria-hidden="true" />
                </button>
              )}

              <img
                src={lightboxState.items[lightboxState.index].url}
                alt={lightboxState.items[lightboxState.index].name || 'Full view'}
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxZoomed((z) => !z);
                }}
                className={`rounded-lg shadow-2xl transition-all duration-200 ${
                  lightboxZoomed
                    ? 'max-h-none max-w-none w-auto scale-100 cursor-zoom-out'
                    : 'max-h-full max-w-full object-contain cursor-zoom-in'
                }`}
              />

              {lightboxState.items.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setLightboxZoomed(false);
                    setLightboxState((prev) =>
                      prev
                        ? {
                            ...prev,
                            index: (prev.index + 1) % prev.items.length,
                          }
                        : null,
                    );
                  }}
                  aria-label="Next image"
                  className="fixed right-3 sm:right-5 top-1/2 -translate-y-1/2 z-10 p-3 rounded-full bg-black/60 hover:bg-black/80 border border-white/15 text-white cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" aria-hidden="true" />
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
