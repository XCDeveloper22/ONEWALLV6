import type { User } from '@supabase/supabase-js';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  Ban,
  Check,
  CheckCheck,
  Copy,
  CornerUpLeft,
  Download,
  Eraser,
  ExternalLink,
  Flag,
  Loader2,
  MessageCircle,
  MessageSquare,
  Mic,
  MoreVertical,
  Paperclip,
  Phone,
  Search,
  Send,
  Smile,
  ThumbsUp,
  Trash2,
  User as UserIcon,
  Video,
  VolumeX,
  X,
  Sparkles,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  type ClipboardEvent as ReactClipboardEvent,
  type DragEvent as ReactDragEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { type RecordedVoiceNote, useVoiceRecorder } from '../hooks/useVoiceRecorder';
import { useViewport } from '../hooks/useViewport';
import { CallLogCard, parseCallLogMessage } from '../lib/callLog';
import { isOwnerEmail } from '../lib/identity';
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
import { parseSharedPostMessage, SharedPostCard } from '../lib/sharedPost';
import {
  CHAT_ATTACHMENT_ACCEPT_ATTR,
  isAudioMediaItem,
  summarizeMediaAttachments,
  uploadFeedMediaFiles,
  validateFeedFile,
} from '../services/feedService';
import {
  ChatFileAttachmentCard,
  type StagedComposerAttachment,
  StagedMediaPreviewChip,
  VoiceMessagePlayer,
  VoiceRecordingComposerBar,
} from './ChatMediaAttachments';
import { extractUniqueUrls } from '../services/linkPreviewService';
import {
  checkDuplicateSpam,
  checkRateLimit,
  useUserSafety,
} from '../services/moderationService';
import { useMessageReactions } from '../services/messageReactionsService';
import {
  deleteDirectMessage,
  type DmTypingController,
  markConversationAsRead,
  sendDirectMessage,
  type SocialSetupReason,
  subscribeToDmTyping,
} from '../services/socialService';
import type { VerificationMap } from '../services/verificationService';
import { type DirectMessageRecord, type UserFollowRecord } from '../types/social';
import { isVideoMediaUrl } from '../types/stories';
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
import { SocialSetupCard } from './SocialSetupCard';
import { useToast } from './ToastProvider';

interface PrivateMessagesViewProps {
  user: User;
  displayName: string;
  avatarUrl: string | null;
  verificationMap: VerificationMap;
  membersMap: Record<string, ResolvedMemberProfile>;
  developerUserIds?: string[];
  readOnlyMode?: { enabled: boolean; message: string };
  follows: UserFollowRecord[];
  messages: DirectMessageRecord[];
  selectedPartnerId: string | null;
  isLoading: boolean;
  setupReason: SocialSetupReason | null;
  errorBanner: string | null;
  onSelectPartner: (partnerId: string) => void;
  onOpenProfile: (userId: string) => void;
  onMessageSent: (msg: DirectMessageRecord) => void;
  onMessageDeleted: (id: string) => void;
  onConversationRead: (partnerId: string) => void;
  onRetrySetup: () => void;
  onServiceError: (err: unknown) => void;
  onOpenWorldChat?: () => void;
  onBackToThreads?: () => void;
  onStartPrivateCall?: (member: ResolvedMemberProfile, withVideo: boolean) => void;
  onOpenFeedPost?: (postId: string) => void;
  onRequestDeleteChat?: (partnerId: string, mode?: 'delete' | 'clear') => void;
  worldChatOnlineCount?: number;
  unreadWorldChatCount?: number;
  worldChatPreview?: string;
}

const DM_EMOJIS = ['😀', '😂', '❤️', '🔥', '👍', '🎉', '🙌', '🤔', '😢', '👏', '💯'];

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

function formatClock(iso: string): string {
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
  const key = getDateKey(iso);
  if (key === todayKey) return 'Today';
  if (key === yesterdayKey) return 'Yesterday';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(d);
}

export function PrivateMessagesView({
  user,
  displayName,
  avatarUrl,
  verificationMap,
  membersMap,
  developerUserIds = [],
  readOnlyMode,
  follows,
  messages,
  selectedPartnerId,
  isLoading,
  setupReason,
  errorBanner,
  onSelectPartner,
  onOpenProfile,
  onMessageSent,
  onMessageDeleted,
  onConversationRead,
  onRetrySetup,
  onServiceError,
  onOpenWorldChat,
  onBackToThreads,
  onStartPrivateCall,
  onOpenFeedPost,
  onRequestDeleteChat,
  worldChatOnlineCount = 0,
  unreadWorldChatCount = 0,
  worldChatPreview,
}: PrivateMessagesViewProps) {
  const viewport = useViewport();
  const { showToast } = useToast();
  const isOwner = isOwnerEmail(user.email);
  const isReadOnlyLocked = !isOwner && Boolean(readOnlyMode?.enabled);
  const { safety, toggleBlockUser, toggleMuteUser } = useUserSafety(user.id);
  const [draftBody, setDraftBody] = useState('');
  const [composerCursor, setComposerCursor] = useState<number | null>(null);
  const [dismissedPreviewUrls, setDismissedPreviewUrls] = useState<string[]>([]);
  const [suppressedMsgPreviews, setSuppressedMsgPreviews] = useState<Record<string, string[]>>({});
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showOptionsMenu, setShowOptionsMenu] = useState(false);
  const [showInChatSearch, setShowInChatSearch] = useState(false);
  const [inChatQuery, setInChatQuery] = useState('');
  const [reportTarget, setReportTarget] = useState<ReportTargetRequest | null>(null);
  const [stagedAttachment, setStagedAttachment] = useState<StagedComposerAttachment | null>(null);
  const voiceRecorder = useVoiceRecorder();
  const [isDragOver, setIsDragOver] = useState(false);
  const [copiedLightbox, setCopiedLightbox] = useState(false);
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
  const [typingBySender, setTypingBySender] = useState<Record<string, string>>({});
  const [memberPickerQuery, setMemberPickerQuery] = useState('');
  const [lightboxUrl, setLightboxUrl] = useState<{ url: string; name: string } | null>(null);
  const [activeActionMsgId, setActiveActionMsgId] = useState<string | null>(null);
  const [reactingMsgId, setReactingMsgId] = useState<string | null>(null);
  const [inspectingReactionsMsgId, setInspectingReactionsMsgId] = useState<string | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [swipeReplyOffset, setSwipeReplyOffset] = useState<{ id: string; offset: number } | null>(
    null,
  );
  const [isAtBottom, setIsAtBottom] = useState(true);

  const dmThemeKey = selectedPartnerId ? `onewall_dm_theme_${[user.id, selectedPartnerId].sort().join('_')}` : null;
  const [dmTheme, setDmTheme] = useState<'blue' | 'maroon' | 'emerald' | 'violet' | 'sunset' | 'pink'>('maroon');
  const [showThemePicker, setShowThemePicker] = useState(false);

  useEffect(() => {
    if (!dmThemeKey) return;
    const saved = localStorage.getItem(dmThemeKey);
    if (saved && ['blue', 'maroon', 'emerald', 'violet', 'sunset', 'pink'].includes(saved)) {
      setDmTheme(saved as any);
    } else {
      setDmTheme('maroon');
    }
  }, [dmThemeKey]);

  const handleSetDmTheme = (newTheme: 'blue' | 'maroon' | 'emerald' | 'violet' | 'sunset' | 'pink') => {
    setDmTheme(newTheme);
    if (dmThemeKey) {
      localStorage.setItem(dmThemeKey, newTheme);
      window.dispatchEvent(new Event('storage'));
    }
    setShowThemePicker(false);
    showToast({ type: 'success', title: 'Messenger theme updated for this chat' });
  };

  const THEME_STYLES = {
    blue: {
      bg: 'bg-gradient-to-br from-[#0084FF] to-[#00C6FF]',
      text: 'text-[#0084FF]',
      ring: 'ring-[#0084FF]',
    },
    maroon: {
      bg: 'bg-gradient-to-br from-[#6B0F2B] via-[#881337] to-[#9F1239]',
      text: 'text-[#881337]',
      ring: 'ring-[#881337]',
    },
    emerald: {
      bg: 'bg-gradient-to-br from-[#047857] via-[#059669] to-[#10B981]',
      text: 'text-[#059669]',
      ring: 'ring-[#059669]',
    },
    violet: {
      bg: 'bg-gradient-to-br from-[#6D28D9] via-[#7C3AED] to-[#8B5CF6]',
      text: 'text-[#7C3AED]',
      ring: 'ring-[#7C3AED]',
    },
    sunset: {
      bg: 'bg-gradient-to-br from-[#C2410C] via-[#EA580C] to-[#F97316]',
      text: 'text-[#EA580C]',
      ring: 'ring-[#EA580C]',
    },
    pink: {
      bg: 'bg-gradient-to-br from-[#BE185D] via-[#DB2777] to-[#EC4899]',
      text: 'text-[#DB2777]',
      ring: 'ring-[#DB2777]',
    },
  };
  const currentTheme = THEME_STYLES[dmTheme] ?? THEME_STYLES.maroon;

  const { getSummary: getReactionSummary, toggleReaction } = useMessageReactions(
    'dm',
    user.id,
    displayName,
  );

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const messageRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const optionsMenuRef = useRef<HTMLDivElement>(null);
  const typingControllerRef = useRef<DmTypingController | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);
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
  const highlightTimerRef = useRef<number | null>(null);
  const suppressNextBubbleClickRef = useRef(false);
  const isAtBottomRef = useRef(true);
  const justSentRef = useRef(false);
  const prevThreadCountRef = useRef(0);

  useEffect(() => {
    const controller = subscribeToDmTyping(user.id, displayName, (next) => {
      setTypingBySender(next);
    });
    typingControllerRef.current = controller;
    return () => {
      typingControllerRef.current = null;
      void controller.cleanup();
    };
  }, [user.id, displayName]);

  useEffect(() => {
    setShowOptionsMenu(false);
    setShowInChatSearch(false);
    setInChatQuery('');
    setShowEmojiPicker(false);
    setDismissedPreviewUrls([]);
    setReactingMsgId(null);
    setInspectingReactionsMsgId(null);
    voiceRecorder.cancelRecording();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPartnerId]);

  useEffect(() => {
    if (!reactingMsgId && !inspectingReactionsMsgId) return;
    const onGlobalClick = () => {
      setReactingMsgId(null);
      setInspectingReactionsMsgId(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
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
    if (!showOptionsMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (optionsMenuRef.current && !optionsMenuRef.current.contains(e.target as Node)) {
        setShowOptionsMenu(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [showOptionsMenu]);

  useEffect(() => {
    return () => {
      if (stagedAttachment?.previewUrl) URL.revokeObjectURL(stagedAttachment.previewUrl);
      if (longPressTimerRef.current) {
        window.clearTimeout(longPressTimerRef.current);
      }
      if (highlightTimerRef.current) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, [stagedAttachment]);

  const activePartner = selectedPartnerId ? membersMap[selectedPartnerId] ?? null : null;
  const isPartnerBlocked = Boolean(
    selectedPartnerId && safety.blockedUserIds.includes(selectedPartnerId),
  );
  const isPartnerMuted = Boolean(
    selectedPartnerId && safety.mutedUserIds.includes(selectedPartnerId),
  );

  const threadMessages = useMemo(() => {
    if (!selectedPartnerId) return [];
    const raw = messages
      .filter(
        (m) =>
          (m.sender_id === user.id && m.recipient_id === selectedPartnerId) ||
          (m.sender_id === selectedPartnerId && m.recipient_id === user.id),
      )
      .slice()
      .sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
      );
    const q = inChatQuery.trim().toLowerCase();
    if (!q) return raw;
    return raw.filter((m) => m.body.toLowerCase().includes(q));
  }, [messages, user.id, selectedPartnerId, inChatQuery]);

  const messagesById = useMemo(() => {
    const map = new Map<string, DirectMessageRecord>();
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

  useEffect(() => {
    if (!selectedPartnerId) return;
    const hasUnreadFromPartner = threadMessages.some(
      (m) => m.sender_id === selectedPartnerId && m.recipient_id === user.id && !m.read_at,
    );
    if (hasUnreadFromPartner) {
      void markConversationAsRead(user.id, selectedPartnerId).then(() => {
        onConversationRead(selectedPartnerId);
      });
    }
  }, [selectedPartnerId, threadMessages, user.id, onConversationRead]);

  const scrollToBottom = (behavior: ScrollBehavior = 'auto') => {
    const el = scrollRef.current;
    if (!el) return;
    if (behavior === 'auto') {
      el.scrollTop = el.scrollHeight;
    } else {
      el.scrollTo({ top: el.scrollHeight, behavior });
    }
    isAtBottomRef.current = true;
    setIsAtBottom(true);
  };

  const jumpToMessageById = (targetId: string) => {
    const container = scrollRef.current;
    const node = messageRefs.current.get(targetId);
    if (!container || !node) return;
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
    setHighlightedId(targetId);
    if (highlightTimerRef.current) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => setHighlightedId(null), 1500);
  };

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const atBottom = distanceFromBottom < 90;
    isAtBottomRef.current = atBottom;
    setIsAtBottom(atBottom);
  };

  useEffect(() => {
    isAtBottomRef.current = true;
    setIsAtBottom(true);
    prevThreadCountRef.current = threadMessages.length;
    if (!selectedPartnerId || isLoading) return;
    const raf = window.requestAnimationFrame(() => scrollToBottom('auto'));
    return () => window.cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPartnerId, isLoading]);

  useEffect(() => {
    if (!selectedPartnerId || isLoading) return;
    const prev = prevThreadCountRef.current;
    prevThreadCountRef.current = threadMessages.length;
    if (threadMessages.length > prev && (justSentRef.current || isAtBottomRef.current)) {
      justSentRef.current = false;
      window.requestAnimationFrame(() => scrollToBottom('smooth'));
    } else {
      justSentRef.current = false;
    }
  }, [selectedPartnerId, isLoading, threadMessages.length]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let lastHeight = el.clientHeight;
    const observer = new ResizeObserver(() => {
      const nextHeight = el.clientHeight;
      if (
        (lastHeight === 0 && nextHeight > 0) ||
        (nextHeight > 0 && nextHeight !== lastHeight && isAtBottomRef.current)
      ) {
        el.scrollTop = el.scrollHeight;
      }
      lastHeight = nextHeight;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [selectedPartnerId]);

  useEffect(() => {
    if (!viewport.isMobile || !selectedPartnerId) return;
    if (isAtBottomRef.current) {
      const raf = window.requestAnimationFrame(() => scrollToBottom('auto'));
      return () => window.cancelAnimationFrame(raf);
    }
  }, [viewport.isMobile, viewport.visualHeight, selectedPartnerId]);

  const otherMembers = useMemo(() => {
    const q = memberPickerQuery.trim().toLowerCase();
    const myFollowing = new Set(
      follows.filter((f) => f.follower_id === user.id).map((f) => f.following_id),
    );
    const myFollowers = new Set(
      follows.filter((f) => f.following_id === user.id).map((f) => f.follower_id),
    );

    return Object.values(membersMap)
      .filter(
        (m) =>
          m.user_id !== user.id &&
          !safety.blockedUserIds.includes(m.user_id) &&
          myFollowing.has(m.user_id) &&
          myFollowers.has(m.user_id),
      )
      .filter((m) => {
        if (!q) return true;
        return (
          m.display_name.toLowerCase().includes(q) ||
          m.username.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aFriend = myFollowing.has(a.user_id) && myFollowers.has(a.user_id) ? 1 : 0;
        const bFriend = myFollowing.has(b.user_id) && myFollowers.has(b.user_id) ? 1 : 0;
        if (aFriend !== bFriend) return bFriend - aFriend;
        if (a.is_online !== b.is_online) return a.is_online ? -1 : 1;
        return a.display_name.localeCompare(b.display_name);
      });
  }, [membersMap, follows, user.id, memberPickerQuery, safety.blockedUserIds]);

  const isMutualFriend = useMemo(() => {
    if (!selectedPartnerId) return false;
    const iFollow = follows.some(
      (f) => f.follower_id === user.id && f.following_id === selectedPartnerId,
    );
    const followsMe = follows.some(
      (f) => f.follower_id === selectedPartnerId && f.following_id === user.id,
    );
    return iFollow && followsMe;
  }, [follows, user.id, selectedPartnerId]);

  const activeComposerAttachment: StagedComposerAttachment | null = useMemo(() => {
    if (voiceRecorder.recordedVoice) {
      return {
        file: voiceRecorder.recordedVoice.file,
        previewUrl: voiceRecorder.recordedVoice.previewUrl,
        mediaType: 'audio',
        durationSec: voiceRecorder.recordedVoice.durationSec,
      };
    }
    return stagedAttachment;
  }, [voiceRecorder.recordedVoice, stagedAttachment]);

  function stageSelectedFile(file: File) {
    const checked = validateFeedFile(file);
    if ('error' in checked) {
      setComposerError(checked.error);
      return;
    }
    setComposerError(null);
    voiceRecorder.clearRecorded();
    setStagedAttachment((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return {
        file,
        previewUrl: URL.createObjectURL(file),
        mediaType: checked.type,
      };
    });
  }

  function handlePickAttachment(files: FileList | null) {
    if (!files || files.length === 0) return;
    stageSelectedFile(files[0]);
  }

  function handlePaste(e: ReactClipboardEvent<HTMLTextAreaElement>) {
    const immediateFile = extractImmediateClipboardImageFile(e.clipboardData);
    if (immediateFile) {
      e.preventDefault();
      stageSelectedFile(immediateFile);
      return;
    }

    const copiedUrl = detectClipboardCopiedPictureUrl(e.clipboardData);
    if (copiedUrl) {
      e.preventDefault();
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
  }

  function handleDrop(e: ReactDragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragOver(false);
    const files = e.dataTransfer?.files;
    if (files && files.length > 0) {
      stageSelectedFile(files[0]);
    }
  }

  function handleDraftChange(value: string, cursorPos?: number | null) {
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
    if (!selectedPartnerId) return;
    if (value.trim().length > 0) {
      typingControllerRef.current?.sendTyping(selectedPartnerId, true);
      if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = window.setTimeout(() => {
        typingControllerRef.current?.sendTyping(selectedPartnerId, false);
      }, 2200);
    } else {
      typingControllerRef.current?.sendTyping(selectedPartnerId, false);
    }
  }

  function handleInsertEmoji(emoji: string) {
    const pos = composerCursor ?? draftBody.length;
    const next = `${draftBody.slice(0, pos)}${emoji}${draftBody.slice(pos)}`;
    handleDraftChange(next, pos + emoji.length);
    setShowEmojiPicker(false);
    textareaRef.current?.focus();
  }

  async function handleSend(
    overrideText?: string,
    voiceOverride?: RecordedVoiceNote | null,
  ) {
    if (!selectedPartnerId || isSending || isPartnerBlocked) return;
    if (isReadOnlyLocked) {
      const msg = readOnlyMode?.message || 'Community is currently in read-only mode.';
      setComposerError(msg);
      showToast({ type: 'warning', title: 'Read-only mode', message: msg });
      return;
    }
    const isOverride = typeof overrideText === 'string';
    const rawBody = isOverride ? overrideText : draftBody;
    const clean = rawBody.trim();
    const attachmentToSend: StagedComposerAttachment | null = isOverride
      ? null
      : voiceOverride
        ? {
            file: voiceOverride.file,
            previewUrl: voiceOverride.previewUrl,
            mediaType: 'audio',
            durationSec: voiceOverride.durationSec,
          }
        : activeComposerAttachment;

    if (!clean && !attachmentToSend) return;

    const rl = checkRateLimit(`dm:${user.id}`, 12, 15_000);
    if (!rl.allowed) {
      const msg = `You're sending messages too quickly. Please wait ${rl.waitSeconds}s.`;
      setComposerError(msg);
      showToast({ type: 'warning', title: 'Slow down', message: msg });
      return;
    }
    if (clean && checkDuplicateSpam(user.id, clean)) {
      const msg = 'Duplicate spam detected. Please avoid sending identical messages repeatedly.';
      setComposerError(msg);
      showToast({ type: 'warning', title: 'Duplicate message blocked', message: msg });
      return;
    }

    setIsSending(true);
    setComposerError(null);
    voiceRecorder.setError(null);
    typingControllerRef.current?.sendTyping(selectedPartnerId, false);

    try {
      const rawUploaded = attachmentToSend
        ? await uploadFeedMediaFiles(user.id, [attachmentToSend.file])
        : [];
      const uploadedMedia =
        attachmentToSend?.durationSec && rawUploaded[0]
          ? [
              { ...rawUploaded[0], durationSec: attachmentToSend.durationSec },
              ...rawUploaded.slice(1),
            ]
          : rawUploaded;

      const created = await sendDirectMessage({
        senderId: user.id,
        recipientId: selectedPartnerId,
        senderName: displayName,
        senderAvatar: avatarUrl ?? '',
        body: clean,
        media: uploadedMedia,
        replyTo:
          !isOverride && replyTo
            ? { id: replyTo.id, preview: replyTo.preview }
            : null,
      });

      if (!isOverride) {
        if (dismissedPreviewUrls.length > 0) {
          setSuppressedMsgPreviews((prev) => ({
            ...prev,
            [created.id]: dismissedPreviewUrls,
          }));
        }

        if (stagedAttachment?.previewUrl) {
          URL.revokeObjectURL(stagedAttachment.previewUrl);
        }
        setStagedAttachment(null);
        voiceRecorder.clearRecorded();
        setDraftBody('');
        setDismissedPreviewUrls([]);
        setShowEmojiPicker(false);
        if (textareaRef.current) {
          textareaRef.current.style.height = 'auto';
        }
        setReplyTo(null);
      }
      justSentRef.current = true;
      onMessageSent(created);
      window.requestAnimationFrame(() => scrollToBottom('smooth'));
    } catch (err) {
      if (err instanceof Error && err.name === 'SocialSetupError') {
        onServiceError(err);
      } else {
        const msg = err instanceof Error ? err.message : 'Failed to send message.';
        setComposerError(msg);
        showToast({ type: 'error', title: 'Message failed', message: msg });
      }
    } finally {
      setIsSending(false);
    }
  }

  async function handleStopAndSendVoice() {
    const note = await voiceRecorder.stopRecording();
    if (note) {
      await handleSend(undefined, note);
    }
  }

  async function handleDelete(msg: DirectMessageRecord) {
    if (msg.sender_id !== user.id || deletingId) return;
    setDeletingId(msg.id);
    try {
      await deleteDirectMessage(msg, user.id);
      setConfirmDeleteId(null);
      onMessageDeleted(msg.id);
      showToast({ type: 'info', title: 'Message removed' });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Could not delete message.';
      setComposerError(errMsg);
      showToast({ type: 'error', title: 'Delete failed', message: errMsg });
    } finally {
      setDeletingId(null);
    }
  }

  if (setupReason !== null) {
    return (
      <SocialSetupCard
        reason={setupReason}
        featureName="Messenger"
        isOwner={isOwner}
        onRetry={onRetrySetup}
      />
    );
  }

  if (!selectedPartnerId) {
    return (
      <div className="flex-1 min-h-0 overflow-y-auto px-3.5 sm:px-6 lg:px-8 pt-[max(0.75rem,env(safe-area-inset-top))] md:pt-5 pb-[max(1rem,env(safe-area-inset-bottom))] bg-[#FCF9FA] dark:bg-zinc-950 md:bg-transparent">
        <div className="max-w-3xl mx-auto space-y-4">
          <div className="flex items-center gap-3">
            {onBackToThreads && (
              <button
                type="button"
                onClick={onBackToThreads}
                aria-label="Back to Chats"
                className="md:hidden w-11 h-11 rounded-full glass-subtle text-[#881337] dark:text-rose-300 flex items-center justify-center shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5" aria-hidden="true" />
              </button>
            )}
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-[#1C1014] dark:text-zinc-100">
                New message
              </h1>
              <p className="text-xs sm:text-sm text-[#5C434B] dark:text-zinc-400">
                Choose a friend on ONEWALL to message or open World Chat.
              </p>
            </div>
          </div>

          <div className="relative">
            <Search
              className="w-4 h-4 text-[#5C434B] dark:text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={memberPickerQuery}
              onChange={(e) => setMemberPickerQuery(e.target.value)}
              placeholder="To: Search friends by name or @username..."
              className="w-full pl-10 pr-4 py-2 min-h-[44px] text-[16px] md:text-sm glass-input border border-transparent focus:border-[#881337]/40 rounded-full focus:outline-none text-[#1C1014] dark:text-zinc-100 placeholder:text-[#5C434B] dark:placeholder:text-zinc-400"
            />
          </div>

          {onOpenWorldChat && (
            <button
              type="button"
              onClick={onOpenWorldChat}
              className="w-full flex items-center justify-between gap-3 p-3.5 glass-surface hover:border-[#881337]/30 rounded-2xl text-left transition-all cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative w-11 h-11 rounded-full bg-white dark:bg-zinc-900 ring-1 ring-black/10 dark:ring-white/15 flex items-center justify-center shrink-0 p-1 shadow-xs">
                  <img
                    src="/onewallnewlogo.png?v=6"
                    alt="World Chat"
                    className="w-full h-full rounded-full object-contain"
                  />
                  <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-[#FCF9FA] dark:ring-zinc-950" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[15px] font-bold text-[#1C1014] dark:text-zinc-100">
                      World Chat
                    </span>
                    <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
                      · {worldChatOnlineCount} online
                    </span>
                  </div>
                  <p className="text-xs text-[#5C434B] dark:text-zinc-400 truncate">
                    {worldChatPreview || 'Open global community group chat'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {unreadWorldChatCount > 0 && (
                  <span className="min-w-[20px] h-[20px] px-1.5 inline-flex items-center justify-center text-[11px] font-bold text-white bg-[#881337] rounded-full tabular-nums">
                    {unreadWorldChatCount > 99 ? '99+' : unreadWorldChatCount}
                  </span>
                )}
                <span className="text-xs font-semibold text-[#881337] dark:text-rose-300">Open</span>
              </div>
            </button>
          )}

          {otherMembers.length === 0 ? (
            <div className="glass-surface rounded-2xl p-8 text-center text-sm text-[#5C434B] dark:text-zinc-400">
              {memberPickerQuery.trim()
                ? 'No friends match your search.'
                : 'No mutual friends yet. Follow each other on ONEWALL to chat privately, or open World Chat above.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {otherMembers.map((member) => {
                const mOwner =
                  member.is_owner || Boolean(verificationMap[member.user_id]?.is_owner);
                const mDeveloper =
                  Boolean(member.is_developer) ||
                  Boolean(verificationMap[member.user_id]?.is_developer) ||
                  developerUserIds.includes(member.user_id);
                const mVerified =
                  member.is_verified || Boolean(verificationMap[member.user_id]?.is_verified);
                return (
                  <button
                    key={member.user_id}
                    type="button"
                    onClick={() => onSelectPartner(member.user_id)}
                    className="flex items-center gap-3 p-3 glass-surface hover:border-[#881337]/30 rounded-2xl text-left transition-all cursor-pointer"
                  >
                    <div className="relative shrink-0">
                      <UserAvatar
                        src={member.avatar_url}
                        name={member.display_name}
                        className="w-11 h-11 border border-[#DEC7CE] dark:border-zinc-700"
                        initialsClassName="text-sm font-bold"
                      />
                      {member.is_online && (
                        <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-zinc-900" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1 min-w-0">
                        <span className="text-sm font-semibold text-[#1C1014] dark:text-zinc-100 break-words leading-snug">
                          {member.display_name}
                        </span>
                        <UserBadges
                          isOwner={mOwner}
                          isDeveloper={mDeveloper}
                          isVerified={mVerified}
                          compact
                        />
                      </div>
                      <p className="text-xs text-[#5C434B] dark:text-zinc-400 break-words">
                        {member.is_online ? 'Active now' : member.username ? `@${member.username}` : 'Tap to message'}
                      </p>
                    </div>
                    <MessageSquare className="w-4 h-4 text-[#881337] dark:text-rose-300 shrink-0" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  const partnerName = activePartner?.display_name ?? 'ONEWALL Member';
  const partnerAvatar = activePartner?.avatar_url || null;
  const partnerOwner =
    Boolean(activePartner?.is_owner) || Boolean(verificationMap[selectedPartnerId]?.is_owner);
  const partnerDeveloper =
    Boolean(activePartner?.is_developer) ||
    Boolean(verificationMap[selectedPartnerId]?.is_developer) ||
    developerUserIds.includes(selectedPartnerId);
  const partnerVerified =
    Boolean(activePartner?.is_verified) ||
    Boolean(verificationMap[selectedPartnerId]?.is_verified);
  const isPartnerTyping = Boolean(typingBySender[selectedPartnerId]);

  const lastOwnMessageId = [...threadMessages]
    .reverse()
    .find((m) => m.sender_id === user.id)?.id;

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
            <Paperclip className="w-4 h-4" aria-hidden="true" />
            <span>Drop file, photo, or audio to send in Messenger</span>
          </div>
        </div>
      )}
      {/* Messenger Conversation Header (Original Maroon/Rose Palette) */}
      <div className="relative z-30 px-2 sm:px-4 pt-[max(0.35rem,env(safe-area-inset-top))] md:pt-1.5 pb-1.5 min-h-[56px] glass-bar backdrop-blur-md border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-1.5 sm:gap-2 shrink-0">
        <div className="flex items-center gap-1 sm:gap-2 min-w-0 flex-1 overflow-hidden">
          {onBackToThreads && (
            <button
              type="button"
              onClick={onBackToThreads}
              aria-label="Back to chats"
              className="md:hidden w-10 h-10 -ml-0.5 rounded-full text-[#881337] dark:text-rose-300 hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenProfile(selectedPartnerId)}
            className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1 overflow-hidden text-left cursor-pointer group"
          >
            <div className="relative shrink-0">
              <UserAvatar
                src={partnerAvatar}
                name={partnerName}
                className="w-9 h-9 border border-black/[0.06] dark:border-white/[0.10]"
                initialsClassName="text-xs font-bold"
              />
              {activePartner?.is_online && (
                <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-[#FCF9FA] dark:ring-zinc-950" />
              )}
            </div>
            <div className="min-w-0 flex-1 overflow-hidden">
              <div className="flex items-center gap-1 min-w-0">
                <h1 className="text-[14px] sm:text-[15px] font-bold text-[#1C1014] dark:text-zinc-100 truncate group-hover:underline leading-tight">
                  {partnerName}
                </h1>
                <span className="shrink-0 inline-flex items-center gap-1">
                  <UserBadges
                    isOwner={partnerOwner}
                    isDeveloper={partnerDeveloper}
                    isVerified={partnerVerified}
                    compact
                  />
                  {isPartnerMuted && (
                    <VolumeX className="w-3.5 h-3.5 text-[#5C434B] dark:text-zinc-400 shrink-0" aria-label="Muted" />
                  )}
                </span>
              </div>
              <p className="text-[11px] sm:text-[12px] font-medium text-[#5C434B] dark:text-zinc-400 truncate leading-tight">
                {isPartnerBlocked
                  ? 'Blocked conversation'
                  : isPartnerTyping
                    ? 'Typing...'
                    : activePartner?.is_online
                      ? 'Active now'
                      : isMutualFriend
                        ? 'Friends on ONEWALL'
                        : activePartner?.username
                          ? `@${activePartner.username}`
                          : 'Messenger'}
              </p>
            </div>
          </button>
        </div>

        {/* Voice Call / Video Call / Options Controls */}
        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0 relative" ref={optionsMenuRef}>
          {onStartPrivateCall && selectedPartnerId && !isPartnerBlocked && (
            <>
              <button
                type="button"
                onClick={() =>
                  onStartPrivateCall(
                    activePartner ?? {
                      user_id: selectedPartnerId,
                      display_name: partnerName,
                      username: '',
                      bio: '',
                      location: '',
                      avatar_url: partnerAvatar ?? '',
                      cover_url: '',
                      banner_tone: 'maroon',
                      is_owner: partnerOwner,
                      is_developer: partnerDeveloper,
                      is_verified: partnerVerified,
                      is_online: false,
                    },
                    false,
                  )
                }
                title={`Audio call ${partnerName}`}
                aria-label={`Audio call ${partnerName}`}
                className="w-10 h-10 rounded-full text-[#881337] dark:text-rose-300 hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <Phone className="w-[18px] h-[18px] sm:w-[19px] sm:h-[19px]" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() =>
                  onStartPrivateCall(
                    activePartner ?? {
                      user_id: selectedPartnerId,
                      display_name: partnerName,
                      username: '',
                      bio: '',
                      location: '',
                      avatar_url: partnerAvatar ?? '',
                      cover_url: '',
                      banner_tone: 'maroon',
                      is_owner: partnerOwner,
                      is_developer: partnerDeveloper,
                      is_verified: partnerVerified,
                      is_online: false,
                    },
                    true,
                  )
                }
                title={`Video call ${partnerName}`}
                aria-label={`Video call ${partnerName}`}
                className="w-10 h-10 rounded-full text-[#881337] dark:text-rose-300 hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <Video className="w-[19px] h-[19px] sm:w-[20px] sm:h-[20px]" aria-hidden="true" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setShowOptionsMenu((prev) => !prev)}
            title="Chat options"
            aria-label="Conversation options"
            aria-expanded={showOptionsMenu}
            className="w-10 h-10 rounded-full bg-black/[0.04] dark:bg-white/[0.06] sm:bg-transparent text-[#881337] dark:text-rose-300 hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <MoreVertical className="w-[19px] h-[19px]" aria-hidden="true" />
          </button>

          {showOptionsMenu && (
            <div className="absolute right-0 top-12 w-56 max-w-[calc(100vw-1rem)] rounded-2xl glass-modal py-1.5 z-50">
              <button
                type="button"
                onClick={() => {
                  setShowOptionsMenu(false);
                  onOpenProfile(selectedPartnerId);
                }}
                className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-[#1C1014] dark:text-zinc-100 hover:bg-black/5 dark:hover:bg-white/10 flex items-center gap-2.5 cursor-pointer"
              >
                <UserIcon className="w-4 h-4 text-[#881337] dark:text-rose-300" aria-hidden="true" />
                <span>View Profile</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowOptionsMenu(false);
                  setShowInChatSearch((prev) => !prev);
                }}
                className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-[#1C1014] dark:text-zinc-100 hover:bg-black/5 dark:hover:bg-white/10 flex items-center gap-2.5 cursor-pointer"
              >
                <Search className="w-4 h-4 text-[#881337] dark:text-rose-300" aria-hidden="true" />
                <span>Search in Chat</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowOptionsMenu(false);
                  setShowThemePicker(true);
                }}
                className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-[#1C1014] dark:text-zinc-100 hover:bg-black/5 dark:hover:bg-white/10 flex items-center gap-2.5 cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-[#881337] dark:text-rose-300" aria-hidden="true" />
                <span>Change Theme & Color</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const muted = toggleMuteUser(selectedPartnerId);
                  setShowOptionsMenu(false);
                  showToast({
                    type: 'info',
                    title: muted ? `Muted ${partnerName}` : `Unmuted ${partnerName}`,
                  });
                }}
                className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-[#1C1014] dark:text-zinc-100 hover:bg-black/5 dark:hover:bg-white/10 flex items-center gap-2.5 cursor-pointer"
              >
                <VolumeX className="w-4 h-4 text-[#5C434B] dark:text-zinc-400" aria-hidden="true" />
                <span>{isPartnerMuted ? 'Unmute Conversation' : 'Mute Conversation'}</span>
              </button>
              {onRequestDeleteChat && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setShowOptionsMenu(false);
                      onRequestDeleteChat(selectedPartnerId, 'clear');
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-[#1C1014] dark:text-zinc-100 hover:bg-black/5 dark:hover:bg-white/10 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Eraser className="w-4 h-4 text-[#5C434B] dark:text-zinc-400" aria-hidden="true" />
                    <span>Clear History</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowOptionsMenu(false);
                      onRequestDeleteChat(selectedPartnerId, 'delete');
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-500/10 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    <span>Delete Chat</span>
                  </button>
                </>
              )}
              <div className="my-1 border-t border-black/[0.06] dark:border-white/[0.08]" />
              <button
                type="button"
                onClick={() => {
                  const blocked = toggleBlockUser(selectedPartnerId);
                  setShowOptionsMenu(false);
                  showToast({
                    type: blocked ? 'warning' : 'info',
                    title: blocked ? `Blocked ${partnerName}` : `Unblocked ${partnerName}`,
                  });
                }}
                className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-2.5 cursor-pointer"
              >
                <Ban className="w-4 h-4" aria-hidden="true" />
                <span>{isPartnerBlocked ? 'Unblock Account' : 'Block Account'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowOptionsMenu(false);
                  setReportTarget({
                    targetType: 'account',
                    targetId: selectedPartnerId,
                    targetAuthorId: selectedPartnerId,
                    targetAuthorName: partnerName,
                    targetExcerpt: `Direct conversation with ${partnerName}`,
                  });
                }}
                className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-2.5 cursor-pointer"
              >
                <Flag className="w-4 h-4" aria-hidden="true" />
                <span>Report Account</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Collapsible In-Chat Search Strip */}
      <AnimatePresence>
        {showInChatSearch && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden border-b border-black/[0.06] dark:border-white/[0.08] glass-bar shrink-0"
          >
            <div className="px-3 sm:px-4 py-2 flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-[#5C434B] dark:text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={inChatQuery}
                  onChange={(e) => setInChatQuery(e.target.value)}
                  placeholder={`Search messages with ${partnerName}...`}
                  className="w-full pl-8 pr-3 py-1.5 min-h-[38px] text-[16px] md:text-xs glass-input rounded-full focus:outline-none focus:ring-1 focus:ring-[#881337] text-[#1C1014] dark:text-zinc-100"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setInChatQuery('');
                  setShowInChatSearch(false);
                }}
                className="px-2.5 py-1 text-xs font-semibold text-[#881337] dark:text-rose-300 hover:opacity-80 cursor-pointer"
              >
                Close
              </button>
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

      {/* Clustered Left/Right Messenger Message Stream + Contained Jump Button */}
      <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden bg-[#FCF9FA] dark:bg-zinc-950 md:bg-transparent">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain px-3 sm:px-5 py-3 bg-transparent"
      >
        {isLoading ? (
          <div className="h-full flex items-center justify-center text-sm text-[#5C434B] dark:text-zinc-400 gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-[#881337] dark:text-rose-400" aria-hidden="true" />
            <span>Loading conversation...</span>
          </div>
        ) : threadMessages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center py-8 px-4">
            <UserAvatar
              src={partnerAvatar}
              name={partnerName}
              className="w-16 h-16 border border-[#DEC7CE] dark:border-zinc-700 mb-3"
              initialsClassName="text-lg font-bold"
            />
            <h2 className="font-serif text-base font-bold text-[#1C1014] dark:text-zinc-100">
              {inChatQuery ? 'No matching messages' : partnerName}
            </h2>
            <p className="text-xs text-[#5C434B] dark:text-zinc-400 max-w-xs mt-1">
              {inChatQuery
                ? 'Try a different keyword or clear the search bar above.'
                : "You're connected on ONEWALL. Send a message or start a call above."}
            </p>
          </div>
        ) : (
          <div className="w-full flex flex-col">
            {threadMessages.map((msg, index) => {
              const prev = index > 0 ? threadMessages[index - 1] : null;
              const next = index < threadMessages.length - 1 ? threadMessages[index + 1] : null;
              const isOwn = msg.sender_id === user.id;
              const showDateDivider =
                !prev || getDateKey(prev.created_at) !== getDateKey(msg.created_at);
              const nextDateDivider =
                !next || getDateKey(msg.created_at) !== getDateKey(next.created_at);

              const groupMeta = getMessageGroupMeta({
                prevSenderId: prev?.sender_id,
                currentSenderId: msg.sender_id,
                nextSenderId: next?.sender_id,
                breakBefore: showDateDivider,
                breakAfter: nextDateDivider,
              });
              const { sameAsPrev, sameAsNext } = groupMeta;
              const bubbleRadiusClass = getMessengerBubbleRadiusClass(groupMeta.position, isOwn);

              const isActionsExpanded =
                activeActionMsgId === msg.id ||
                confirmDeleteId === msg.id ||
                reactingMsgId === msg.id;

              const reactionSummary = getReactionSummary(msg.id);

              const callLog = parseCallLogMessage(msg.body || '');
              const { sharedPost, remainingText } = callLog
                ? { sharedPost: null, remainingText: '' }
                : parseSharedPostMessage(msg.body || '');
              const suppressedForMsg = suppressedMsgPreviews[msg.id] || [];
              const messageUrls = extractUniqueUrls(remainingText, 3).filter(
                (u) => !suppressedForMsg.includes(u),
              );

              const repliedMsg = msg.reply_to_id ? messagesById.get(msg.reply_to_id) : undefined;
              const repliedCallLog = repliedMsg ? parseCallLogMessage(repliedMsg.body || '') : null;
              const repliedSharedPost =
                repliedMsg && !repliedCallLog
                  ? parseSharedPostMessage(repliedMsg.body || '').sharedPost
                  : null;
              const replyHeaderLabel = msg.reply_to_id
                ? isOwn
                  ? repliedMsg?.sender_id === user.id
                    ? 'You replied to yourself'
                    : `You replied to ${partnerName}`
                  : repliedMsg?.sender_id === user.id
                    ? `${partnerName} replied to you`
                    : `${partnerName} replied`
                : '';
              const replyPreviewText = repliedCallLog
                ? repliedCallLog.withVideo
                  ? 'Video call log'
                  : 'Audio call log'
                : repliedSharedPost
                  ? `Shared post from ${repliedSharedPost.author}`
                  : msg.reply_to_preview ||
                    summarizeMediaAttachments(repliedMsg?.media ?? [], 'noun') ||
                    'Attachment';
              const replyThumbnailUrl =
                repliedMsg?.media.find(
                  (m) =>
                    m.type === 'image' &&
                    !isVideoMediaUrl(m.url, m.path) &&
                    !isAudioMediaItem(m),
                )?.url ?? null;
              const isHighlighted = highlightedId === msg.id;
              const swipeOffset = swipeReplyOffset?.id === msg.id ? swipeReplyOffset.offset : 0;

              const triggerReplyToMsg = () => {
                setReplyTo({
                  id: msg.id,
                  author: isOwn ? 'yourself' : partnerName,
                  preview: callLog
                    ? callLog.withVideo
                      ? 'Video call log'
                      : 'Audio call log'
                    : sharedPost
                      ? `Shared post from ${sharedPost.author}`
                      : msg.body.trim() ||
                        summarizeMediaAttachments(msg.media, 'noun') ||
                        'Attachment',
                  thumbnailUrl:
                    msg.media.find(
                      (m) =>
                        m.type === 'image' &&
                        !isVideoMediaUrl(m.url, m.path) &&
                        !isAudioMediaItem(m),
                    )?.url ?? null,
                });
                window.requestAnimationFrame(() => textareaRef.current?.focus());
              };

              return (
                <div
                  key={msg.id}
                  data-group-position={groupMeta.position}
                  ref={(el) => {
                    if (el) {
                      messageRefs.current.set(msg.id, el);
                    } else {
                      messageRefs.current.delete(msg.id);
                    }
                  }}
                  className={`w-full ${sameAsPrev ? 'mt-[2px]' : 'mt-3.5 first:mt-0'} ${
                    reactionSummary.totalCount > 0 ? 'mb-1.5' : ''
                  }`}
                >
                  {showDateDivider && (
                    <div className="flex items-center justify-center my-2.5">
                      <span className="text-[11px] font-medium text-[#5C434B] dark:text-zinc-400 px-2.5 py-0.5 rounded-full glass-subtle">
                        {formatDateDivider(msg.created_at)}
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
                        const rawOffset = tracker.isOwn ? Math.min(0, Math.max(-56, dx)) : Math.max(0, Math.min(56, dx));
                        tracker.offset = rawOffset;
                        if (Math.abs(rawOffset) > 6 && longPressTimerRef.current) {
                          window.clearTimeout(longPressTimerRef.current);
                          longPressTimerRef.current = null;
                        }
                        setSwipeReplyOffset(Math.abs(rawOffset) > 4 ? { id: msg.id, offset: rawOffset } : null);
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
                    {!isOwn && (
                      <div className="w-7 shrink-0 flex items-end">
                        {!sameAsNext ? (
                          <div className="relative">
                            <UserAvatar
                              src={partnerAvatar}
                              name={partnerName}
                              className="w-7 h-7 border border-[#DEC7CE] dark:border-zinc-700"
                              initialsClassName="text-[10px] font-bold"
                            />
                          </div>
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

                    {/* Consistent Rounded Bubble + Messenger Stacked Reply & Reaction Picker */}
                    <div
                      className={`relative flex flex-col min-w-0 max-w-[82%] sm:max-w-[68%] ${
                        isOwn ? 'items-end' : 'items-start'
                      }`}
                    >
                      {msg.reply_to_id && (
                        <MessengerReplyThread
                          isOwn={isOwn}
                          label={replyHeaderLabel}
                          previewText={replyPreviewText}
                          mediaThumbnailUrl={replyThumbnailUrl}
                          onJumpToOriginal={
                            repliedMsg ? () => jumpToMessageById(repliedMsg.id) : undefined
                          }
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
                        title={formatClock(msg.created_at)}
                        className={`relative z-10 w-fit max-w-full min-w-0 select-none ${bubbleRadiusClass} ${
                          sharedPost && !remainingText && msg.media.length === 0
                            ? 'p-1.5 bg-transparent'
                            : isOwn
                              ? `px-3.5 py-2 ${currentTheme.bg} text-white shadow-xs`
                              : 'px-3.5 py-2 glass-surface text-[#1C1014] dark:text-zinc-100'
                        } text-[15px] leading-[1.42] space-y-2 transition-all ${
                          isHighlighted ? `ring-2 ${currentTheme.ring} ring-offset-2` : ''
                        }`}
                      >

                      {callLog && (
                        <CallLogCard
                          log={callLog}
                          isOwnBubble={isOwn}
                          onCallBack={
                            onStartPrivateCall
                              ? (withVideo) =>
                                  onStartPrivateCall(
                                    activePartner ?? {
                                      user_id: selectedPartnerId,
                                      display_name: partnerName,
                                      username: '',
                                      bio: '',
                                      location: '',
                                      avatar_url: partnerAvatar ?? '',
                                      cover_url: '',
                                      banner_tone: 'maroon',
                                      is_owner: partnerOwner,
                                      is_verified: partnerVerified,
                                      is_online: false,
                                    },
                                    withVideo,
                                  )
                              : undefined
                          }
                        />
                      )}

                      {sharedPost && (
                        <SharedPostCard
                          post={sharedPost}
                          onOpenPost={onOpenFeedPost}
                          isOwnBubble={isOwn}
                        />
                      )}

                      {msg.media.length > 0 && (
                        <div className="space-y-1.5">
                          {msg.media.map((m, idx) => {
                            if (isAudioMediaItem(m)) {
                              return (
                                <VoiceMessagePlayer
                                  key={`${m.url}-${idx}`}
                                  url={m.url}
                                  name={m.name}
                                  durationSec={m.durationSec}
                                  isOwn={isOwn}
                                />
                              );
                            }
                            if (m.type === 'document') {
                              return (
                                <ChatFileAttachmentCard
                                  key={`${m.url}-${idx}`}
                                  item={m}
                                  isOwn={isOwn}
                                />
                              );
                            }
                            const isVideoAttachment =
                              m.type === 'video' || isVideoMediaUrl(m.url, m.path);
                            if (isVideoAttachment) {
                              return (
                                <video
                                  key={`${m.url}-${idx}`}
                                  src={m.url}
                                  controls
                                  playsInline
                                  preload="metadata"
                                  onClick={(e) => e.stopPropagation()}
                                  className="max-h-64 max-w-full rounded-xl border border-black/10 dark:border-white/10 bg-black"
                                />
                              );
                            }
                            return (
                              <button
                                key={`${m.url}-${idx}`}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setLightboxUrl({ url: m.url, name: m.name });
                                }}
                                className="block rounded-xl overflow-hidden border border-black/10 dark:border-white/10 cursor-zoom-in"
                              >
                                <img
                                  src={m.url}
                                  alt={m.name || 'Attachment'}
                                  referrerPolicy="no-referrer"
                                  className="max-h-56 max-w-full object-cover"
                                />
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {remainingText && (
                        <ExpandableText
                          text={remainingText}
                          maxChars={260}
                          maxLines={5}
                          scrollMaxHeightClass="max-h-56"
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

                      {messageUrls.length > 0 && (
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
                        <button
                          type="button"
                          onClick={() =>
                            setReportTarget({
                              targetType: 'message',
                              targetId: msg.id,
                              targetAuthorId: msg.sender_id,
                              targetAuthorName: partnerName,
                              targetExcerpt: remainingText || msg.body || 'Attachment',
                            })
                          }
                          title="Report message"
                          aria-label="Report message"
                          className="w-7 h-7 rounded-full hover:bg-red-50 dark:hover:bg-red-950/40 text-[#5C434B] dark:text-zinc-400 hover:text-red-600 flex items-center justify-center cursor-pointer"
                        >
                          <Flag className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Subtle Seen/Sent + Timestamp only at end of cluster or when tapped */}
                  {(msg.id === lastOwnMessageId || isActionsExpanded) && (
                    <div
                      className={`mt-0.5 flex items-center gap-1 text-[10px] text-[#7A626A] dark:text-zinc-500 tabular-nums ${
                        isOwn ? 'justify-end pr-1' : 'pl-9'
                      }`}
                    >
                      <span>{formatClock(msg.created_at)}</span>
                      {isOwn && msg.id === lastOwnMessageId && (
                        <span className="inline-flex items-center gap-1">
                          {msg.read_at ? (
                            <>
                              <UserAvatar
                                src={partnerAvatar}
                                name={partnerName}
                                alt="Seen"
                                className="w-3.5 h-3.5"
                                customFallback={
                                  <CheckCheck className="w-3 h-3 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                                }
                              />
                              <span className="text-[#5C434B] dark:text-zinc-400 font-medium">
                                Seen
                              </span>
                            </>
                          ) : (
                            <>
                              <Check className="w-3 h-3 text-[#7A626A] dark:text-zinc-500" aria-hidden="true" />
                              <span>Sent</span>
                            </>
                          )}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Messenger Live Typing Dots Bubble */}
            {isPartnerTyping && (
              <div className="mt-3 flex items-end gap-2 justify-start" aria-live="polite">
                <div className="w-7 shrink-0 flex items-end">
                  <UserAvatar
                    src={partnerAvatar}
                    name={partnerName}
                    className="w-7 h-7 border border-black/[0.06] dark:border-white/[0.10]"
                    initialsClassName="text-[10px] font-bold"
                  />
                </div>
                <div className="px-3.5 py-2.5 rounded-[20px] glass-surface inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#881337] dark:bg-rose-400 animate-bounce [animation-delay:-0.25s]" />
                  <span className="w-2 h-2 rounded-full bg-[#881337] dark:bg-rose-400 animate-bounce [animation-delay:-0.12s]" />
                  <span className="w-2 h-2 rounded-full bg-[#881337] dark:bg-rose-400 animate-bounce" />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Floating Jump-to-Latest Button (contained cleanly above composer) */}
      <AnimatePresence>
        {!isAtBottom && threadMessages.length > 0 && (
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

      {/* Bottom Composer with Attachment, Emoji Picker, Link Previews & Mentions */}
      {isPartnerBlocked ? (
        <div className="px-4 py-3 glass-bar border-t border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <p className="text-xs text-[#5C434B] dark:text-zinc-400">
            You blocked {partnerName}. Unblock to continue messaging.
          </p>
          <button
            type="button"
            onClick={() => {
              toggleBlockUser(selectedPartnerId);
              showToast({ type: 'info', title: `Unblocked ${partnerName}` });
            }}
            className="px-3.5 py-2 min-h-[38px] rounded-full text-xs font-semibold bg-[#881337] hover:bg-[#6B0F2B] text-white cursor-pointer shrink-0"
          >
            Unblock
          </button>
        </div>
      ) : isReadOnlyLocked ? (
        <div className="px-4 py-3 bg-amber-50/90 dark:bg-amber-950/35 backdrop-blur-md border-t border-amber-200 dark:border-amber-800/70 flex items-center justify-center shrink-0">
          <p className="text-xs font-medium text-amber-900 dark:text-amber-200 text-center">
            {readOnlyMode?.message || 'Community is currently in read-only mode.'}
          </p>
        </div>
      ) : (
        <div
          className={`px-2 sm:px-3.5 pt-2 ${
            viewport.isKeyboardOpen ? 'pb-2' : 'pb-[max(0.5rem,env(safe-area-inset-bottom))]'
          } glass-bar border-t border-black/[0.06] dark:border-white/[0.08] shrink-0 space-y-1.5 relative`}
        >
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
              {DM_EMOJIS.map((emoji) => (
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

          {activeDraftPreviewUrls.length > 0 && (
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

          {activeComposerAttachment && (
            <StagedMediaPreviewChip
              attachment={activeComposerAttachment}
              onRemove={() => {
                if (voiceRecorder.recordedVoice) {
                  voiceRecorder.clearRecorded();
                } else if (stagedAttachment) {
                  URL.revokeObjectURL(stagedAttachment.previewUrl);
                  setStagedAttachment(null);
                }
              }}
            />
          )}

          {(composerError || voiceRecorder.error) && (
            <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-lg px-3 py-1">
              {composerError || voiceRecorder.error}
            </p>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept={CHAT_ATTACHMENT_ACCEPT_ATTR}
            className="hidden"
            onChange={(e) => {
              handlePickAttachment(e.target.files);
              e.target.value = '';
            }}
          />

          {voiceRecorder.status === 'recording' ? (
            <VoiceRecordingComposerBar
              elapsedSec={voiceRecorder.elapsedSec}
              waveformLevels={voiceRecorder.waveformLevels}
              isSending={isSending}
              onCancel={voiceRecorder.cancelRecording}
              onStopPreview={() => void voiceRecorder.stopRecording()}
              onStopAndSend={() => void handleStopAndSendVoice()}
            />
          ) : (
            <div className="flex items-end gap-1 sm:gap-1.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isSending}
                title="Attach photo, video, audio, or file"
                aria-label="Attach photo, video, audio, or file"
                className="h-11 w-10 md:h-10 md:w-10 flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 text-[#881337] dark:text-rose-300 rounded-full shrink-0 cursor-pointer"
              >
                <Paperclip className="w-5 h-5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setShowEmojiPicker((prev) => !prev)}
                aria-label="Toggle emoji picker"
                aria-expanded={showEmojiPicker}
                className={`h-11 w-10 md:h-10 md:w-10 flex items-center justify-center rounded-full shrink-0 cursor-pointer ${
                  showEmojiPicker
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
                onPaste={handlePaste}
                onKeyDown={(e) => {
                  if (!viewport.isMobile && e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                placeholder="Aa"
                aria-label="Message"
                className="flex-1 min-w-0 min-h-[44px] md:min-h-[40px] max-h-[112px] leading-[1.38] resize-none px-4 py-2.5 text-[16px] md:text-[15px] glass-input border border-transparent focus:border-[#881337]/45 focus:outline-none rounded-[22px] text-[#1C1014] dark:text-zinc-100 placeholder:text-[#5C434B] dark:placeholder:text-zinc-400"
              />

              {voiceRecorder.isSupported && !draftBody.trim() && !activeComposerAttachment && (
                <button
                  type="button"
                  onClick={() => void voiceRecorder.startRecording()}
                  disabled={isSending}
                  title="Send voice message"
                  aria-label="Record voice message"
                  className="h-11 w-10 md:h-10 md:w-10 inline-flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 text-[#881337] dark:text-rose-300 rounded-full shrink-0 cursor-pointer disabled:opacity-40 transition-colors"
                >
                  <Mic className="w-5 h-5" aria-hidden="true" />
                </button>
              )}

              {draftBody.trim() || activeComposerAttachment ? (
                <button
                  type="button"
                  onClick={() => void handleSend()}
                  disabled={isSending}
                  aria-label="Send message"
                  className="h-11 w-11 md:h-10 md:w-10 inline-flex items-center justify-center bg-[#881337] hover:bg-[#6B0F2B] text-white rounded-full shrink-0 cursor-pointer disabled:opacity-40 transition-colors"
                >
                  {isSending ? (
                    <Loader2 className="w-4.5 h-4.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Send className="w-4.5 h-4.5" aria-hidden="true" />
                  )}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleSend('👍')}
                  disabled={isSending}
                  aria-label="Send thumbs up"
                  title="Send like"
                  className="h-11 w-10 md:h-10 md:w-10 inline-flex items-center justify-center hover:bg-black/5 dark:hover:bg-white/10 text-[#881337] dark:text-rose-300 rounded-full shrink-0 cursor-pointer disabled:opacity-40 transition-colors"
                >
                  {isSending ? (
                    <Loader2 className="w-4.5 h-4.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <ThumbsUp className="w-5 h-5" aria-hidden="true" />
                  )}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Report Modal */}
      <ReportModal
        target={reportTarget}
        reporterId={user.id}
        reporterName={displayName}
        onClose={() => setReportTarget(null)}
      />

      {/* Lightbox */}
      <AnimatePresence>
        {lightboxUrl && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setLightboxUrl(null)}
            className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex flex-col p-4"
            role="dialog"
            aria-modal="true"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex items-center justify-end gap-2 pb-3"
            >
              <button
                type="button"
                onClick={() => {
                  void copyPictureToClipboard(lightboxUrl.url, lightboxUrl.name).then((res) => {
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
                className="px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                aria-label="Copy picture"
              >
                {copiedLightbox ? (
                  <Check className="w-4 h-4 text-emerald-300" aria-hidden="true" />
                ) : (
                  <Copy className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{copiedLightbox ? 'Copied' : 'Copy'}</span>
              </button>
              <a
                href={lightboxUrl.url}
                download={lightboxUrl.name || 'onewall-dm-photo'}
                className="p-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"
                aria-label="Download"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
              </a>
              <a
                href={lightboxUrl.url}
                target="_blank"
                rel="noopener noreferrer"
                className="p-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"
                aria-label="Open original"
              >
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
              </a>
              <button
                type="button"
                onClick={() => setLightboxUrl(null)}
                className="p-2.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 flex items-center justify-center min-h-0">
              <img
                src={lightboxUrl.url}
                alt={lightboxUrl.name}
                onClick={(e) => e.stopPropagation()}
                className="max-h-full max-w-full object-contain rounded-xl"
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {showThemePicker && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm glass-modal rounded-2xl p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-base font-bold text-[#1C1014] dark:text-zinc-100">
                Choose Chat Theme
              </h2>
              <button
                type="button"
                onClick={() => setShowThemePicker(false)}
                className="p-1 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[#5C434B] dark:text-zinc-400 cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <p className="text-xs text-[#5C434B] dark:text-zinc-400">
              Pick a messenger color theme. This updates the chat bubbles and accents for both you and {partnerName}.
            </p>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              {[
                { id: 'maroon', name: 'Classic Maroon', color: 'bg-[#881337]' },
                { id: 'blue', name: 'Messenger Blue', color: 'bg-[#0084FF]' },
                { id: 'emerald', name: 'Emerald Green', color: 'bg-[#059669]' },
                { id: 'violet', name: 'Violet Purple', color: 'bg-[#7C3AED]' },
                { id: 'sunset', name: 'Sunset Orange', color: 'bg-[#EA580C]' },
                { id: 'pink', name: 'Hot Pink', color: 'bg-[#DB2777]' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleSetDmTheme(t.id as any)}
                  className={`p-3 rounded-xl border flex items-center gap-2.5 text-xs font-semibold cursor-pointer transition-all ${
                    dmTheme === t.id
                      ? 'border-[#881337] ring-2 ring-[#881337]/30 bg-black/[0.03] dark:bg-white/[0.06]'
                      : 'border-black/[0.08] dark:border-white/[0.08] hover:bg-black/[0.02] dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <span className={`w-4 h-4 rounded-full ${t.color} shrink-0`} />
                  <span className="truncate text-[#1C1014] dark:text-zinc-100">{t.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
