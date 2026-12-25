import type { User } from '@supabase/supabase-js';
import {
  AlertCircle,
  Award,
  Ban,
  Camera,
  Check,
  Crown,
  Edit3,
  ExternalLink,
  FileText,
  Flag,
  Flame,
  FolderOpen,
  Globe2,
  HeartHandshake,
  HelpCircle,
  History,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Loader2,
  Lock,
  MapPin,
  MessageSquare,
  Paperclip,
  PhoneCall,
  Search,
  Send,
  Share2,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  Video,
  VolumeX,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getWebsiteCoverUrl, sanitizeWebsiteAvatarUrl, sanitizeWebsiteCoverUrl } from '../lib/identity';
import {
  answerQaQuestion,
  buildAchievementBadges,
  computeMilestoneLevelSummary,
  createProfileWallPost,
  deleteProfileWallPost,
  deleteQaQuestion,
  EMPTY_USER_BADGE_METRICS,
  fetchProfileQaData,
  fetchProfileWallPosts,
  recordAndGetDailyStreak,
  sendAnonymousQaQuestion,
  subscribeToRealtimeBadgeMetrics,
  updateProfileQaSettings,
} from '../services/communityPlusService';
import {
  createFeedPost,
  DOCUMENT_ACCEPT_ATTR,
  uploadFeedMediaFiles,
  validateFeedFile,
} from '../services/feedService';
import { type FeatureFlags, useUserSafety } from '../services/moderationService';
import {
  ensurePermanentPublicProfileMediaUrl,
  fetchPhotoEngagement,
  fetchProfileMediaRecord,
  fetchUserAlbums,
  fetchUserPhotos,
  subscribeToPhotosAndAlbums,
  upsertProfileMediaRecord,
} from '../services/photosService';
import { UserAvatar } from './UserAvatar';
import { fetchOnewallProfileByIdentifier } from '../services/profilePreviewService';
import { createUserStory } from '../services/storiesService';
import type { VerificationMap } from '../services/verificationService';
import type {
  AchievementBadgeCategory,
  AchievementBadgeItem,
  AchievementBadgeTier,
  ProfileQaQuestionRecord,
  ProfileQaSettingsRecord,
  ProfileWallPostRecord,
  UserBadgeMetrics,
} from '../types/communityPlus';
import type {
  PhotoAlbumRecord,
  PhotoCommentRecord,
  PhotoReactionRecord,
  UserPhotoRecord,
} from '../types/photos';
import type { UserStoryRecord } from '../types/stories';
import {
  followUser,
  getNameChangeCooldownInfo,
  type SocialSetupReason,
  unfollowUser,
  updateOwnProfile,
  updateOwnProfileMedia,
} from '../services/socialService';
import { type FeedPostRecord, isStoryPost, MAX_FEED_MEDIA_COUNT } from '../types/feed';
import type { OnlineUserPresence } from '../types/presence';
import {
  type BannerTone,
  type FeedCommentRecord,
  type FeedReactionRecord,
  NAME_CHANGE_COOLDOWN_DAYS,
  PROFILE_BIO_MAX,
  PROFILE_DISPLAY_NAME_MAX,
  PROFILE_LOCATION_MAX,
  PROFILE_USERNAME_MAX,
  type UserFollowRecord,
  type UserProfileRecord,
} from '../types/social';
import { ExpandableText } from './ExpandableText';
import {
  MilestoneOriginalBadgeIcon,
  MilestoneTargetGlyph,
  OnewallMilestoneCrest,
} from './MilestoneIcons';
import { PhotoUploadModal } from './PhotoUploadModal';
import { PhotoViewerModal } from './PhotoViewerModal';
import { ProfileMediaEditorModal } from './ProfileMediaEditorModal';
import { ProfileAlbumsTab, ProfilePhotosTab } from './ProfilePhotosAlbumsSection';
import { ReportModal, type ReportTargetRequest } from './ReportModal';
import { RichTextWithMentions } from './RichTextWithMentions';
import { UserBadges } from './RoleBadge';
import { SocialSetupCard } from './SocialSetupCard';
import { StoryArchiveModal } from './StoryArchiveModal';
import { useToast } from './ToastProvider';

export interface ResolvedMemberProfile {
  user_id: string;
  display_name: string;
  username: string;
  bio: string;
  location: string;
  avatar_url: string;
  cover_url: string;
  banner_tone: BannerTone;
  name_changed_at?: string | null;
  is_owner: boolean;
  is_developer?: boolean;
  is_verified: boolean;
  is_online: boolean;
  email?: string;
}

interface ProfileViewProps {
  user: User;
  displayName: string;
  avatarUrl: string | null;
  isOwner: boolean;
  isDeveloper?: boolean;
  isVerified: boolean;
  accountSlot?: string;
  verificationMap: VerificationMap;
  membersMap: Record<string, ResolvedMemberProfile>;
  developerUserIds?: string[];
  featureFlags?: FeatureFlags;
  follows: UserFollowRecord[];
  feedPosts: FeedPostRecord[];
  feedComments?: FeedCommentRecord[];
  feedReactions?: FeedReactionRecord[];
  stories?: UserStoryRecord[];
  onlineUsers: OnlineUserPresence[];
  selectedUserId: string | null;
  setupReason: SocialSetupReason | null;
  errorBanner: string | null;
  onSelectUser: (userId: string) => void;
  onStartPrivateMessage: (userId: string) => void;
  onStartPrivateCall?: (member: ResolvedMemberProfile, withVideo: boolean) => void;
  onOpenFeedPost: (postId: string) => void;
  onOpenSettings?: () => void;
  onProfileSaved: (profile: UserProfileRecord) => void;
  onUserUpdated?: (user: User) => void;
  onFollowChanged: () => void;
  onPostCreated?: (post: FeedPostRecord) => void;
  onStoryCreated?: (story: UserStoryRecord) => void;
  onStoryDeleted?: (storyId: string) => void;
  onRetrySetup: () => void;
  onServiceError: (err: unknown) => void;
}

type ProfilePrimaryTab = 'posts' | 'about' | 'friends' | 'photos' | 'albums';

const BANNER_GRADIENTS: Record<BannerTone, string> = {
  maroon: 'from-[#4C0519] via-[#7F1D1D] to-[#9F1239]',
  rosewood: 'from-[#3B0A18] via-[#6D102A] to-[#BE123C]',
  obsidian: 'from-[#1C1014] via-[#4C0519] to-[#2D141B]',
  crimson: 'from-[#580B1F] via-[#9F1239] to-[#E11D48]',
};

const BANNER_LABELS: Record<BannerTone, string> = {
  maroon: 'Royal Maroon',
  rosewood: 'Rosewood',
  obsidian: 'Obsidian',
  crimson: 'Crimson',
};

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

function formatDate(iso: string): string {
  if (!iso) return 'Recently';
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return 'Recently';
  }
}

export function ProfileView({
  user,
  displayName,
  avatarUrl,
  isOwner,
  isDeveloper = false,
  isVerified,
  accountSlot = '4',
  verificationMap,
  membersMap,
  developerUserIds = [],
  featureFlags,
  follows,
  feedPosts,
  feedComments = [],
  feedReactions = [],
  stories = [],
  selectedUserId,
  setupReason,
  errorBanner,
  onSelectUser,
  onStartPrivateMessage,
  onStartPrivateCall,
  onOpenFeedPost,
  onProfileSaved,
  onUserUpdated,
  onFollowChanged,
  onPostCreated,
  onStoryCreated,
  onStoryDeleted,
  onRetrySetup,
  onServiceError,
}: ProfileViewProps) {
  const { showToast } = useToast();
  const { safety, toggleBlockUser, toggleMuteUser } = useUserSafety(user.id);
  const canEditProfile = isOwner || featureFlags?.profileEditing !== false;
  const canUseWallAndQa = featureFlags?.profileWallAndQa !== false;
  const canUseCalls = isOwner || featureFlags?.voiceVideoCalls !== false;
  const canUseStories = isOwner || featureFlags?.stories !== false;
  const [reportTarget, setReportTarget] = useState<ReportTargetRequest | null>(null);
  const userMeta = user.user_metadata as Record<string, unknown> | undefined;
  const metaCoverUrl = getWebsiteCoverUrl(user);
  const metaNameChangedAt =
    typeof userMeta?.name_changed_at === 'string' && userMeta.name_changed_at
      ? userMeta.name_changed_at
      : null;

  const [remoteProfileFallback, setRemoteProfileFallback] =
    useState<ResolvedMemberProfile | null>(null);

  useEffect(() => {
    if (!selectedUserId || membersMap[selectedUserId]) {
      setRemoteProfileFallback(null);
      return;
    }
    let active = true;
    void fetchOnewallProfileByIdentifier(selectedUserId).then((found) => {
      if (!active) return;
      if (!found) {
        setRemoteProfileFallback(null);
        return;
      }
      setRemoteProfileFallback({
        user_id: found.user_id,
        display_name: found.display_name,
        username: found.username,
        bio: found.bio,
        location: '',
        avatar_url: found.avatar_url,
        cover_url: found.cover_url,
        banner_tone: found.banner_tone,
        is_owner: found.is_owner,
        is_developer: found.is_developer,
        is_verified: found.is_verified,
        is_online: false,
      });
    });
    return () => {
      active = false;
    };
  }, [selectedUserId, membersMap]);

  const resolvedRemote =
    selectedUserId && !membersMap[selectedUserId] && remoteProfileFallback
      ? remoteProfileFallback
      : null;

  const activeProfileId =
    selectedUserId && membersMap[selectedUserId]
      ? selectedUserId
      : resolvedRemote
        ? resolvedRemote.user_id
        : user.id;

  const activeProfile: ResolvedMemberProfile =
    membersMap[activeProfileId] ??
    resolvedRemote ?? {
      user_id: user.id,
      display_name: displayName,
      username: displayName.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 18),
      bio: '',
      location: '',
      avatar_url: sanitizeWebsiteAvatarUrl(avatarUrl, user),
      cover_url: metaCoverUrl,
      banner_tone: 'maroon',
      name_changed_at: metaNameChangedAt,
      is_owner: isOwner,
      is_developer: isDeveloper,
      is_verified: isVerified,
      is_online: true,
    };

  const isOwnProfile = activeProfile.user_id === user.id;
  const isProfileBlocked = !isOwnProfile && safety.blockedUserIds.includes(activeProfile.user_id);
  const isProfileMuted = !isOwnProfile && safety.mutedUserIds.includes(activeProfile.user_id);

  const resolvedAvatarUrl = sanitizeWebsiteAvatarUrl(
    activeProfile.avatar_url,
    isOwnProfile ? user : null,
  );
  const resolvedCoverUrl = sanitizeWebsiteCoverUrl(activeProfile.cover_url);
  const coverImgRef = useRef<HTMLImageElement | null>(null);
  const [coverFailed, setCoverFailed] = useState(false);
  const [coverLoaded, setCoverLoaded] = useState(false);
  const [profileAvatarLoadedOk, setProfileAvatarLoadedOk] = useState(Boolean(resolvedAvatarUrl));
  useEffect(() => {
    setCoverFailed(false);
  }, [resolvedCoverUrl]);
  useLayoutEffect(() => {
    if (!resolvedCoverUrl) {
      setCoverLoaded(false);
      return;
    }
    const el = coverImgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setCoverLoaded(true);
    } else {
      setCoverLoaded(false);
    }
  }, [resolvedCoverUrl]);
  const resolvedNameChangedAt =
    activeProfile.name_changed_at || (isOwnProfile ? metaNameChangedAt : null) || null;
  const nameCooldown = useMemo(
    () => getNameChangeCooldownInfo(resolvedNameChangedAt),
    [resolvedNameChangedAt],
  );

  // Facebook-style 5 Profile Navigation Tabs
  const [profileTab, setProfileTab] = useState<ProfilePrimaryTab>('posts');
  const [postsSubTab, setPostsSubTab] = useState<'timeline' | 'wall'>('timeline');
  const [timelineLayout, setTimelineLayout] = useState<'list' | 'grid'>('list');
  const [aboutSubTab, setAboutSubTab] = useState<'overview' | 'badges' | 'ama'>('overview');

  const [memberSearch, setMemberSearch] = useState('');
  const [directoryTab, setDirectoryTab] = useState<'friends' | 'followers' | 'following'>('friends');
  const [isEditing, setIsEditing] = useState(false);
  const [isStoryArchiveOpen, setIsStoryArchiveOpen] = useState(false);

  const [editName, setEditName] = useState(activeProfile.display_name);
  const [editUsername, setEditUsername] = useState(activeProfile.username);
  const [editBio, setEditBio] = useState(activeProfile.bio);
  const [editLocation, setEditLocation] = useState(activeProfile.location);
  const [editBanner, setEditBanner] = useState<BannerTone>(activeProfile.banner_tone);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [busyFollowUserId, setBusyFollowUserId] = useState<string | null>(null);

  // Photos, Albums & Cover Position State
  const [userPhotos, setUserPhotos] = useState<UserPhotoRecord[]>([]);
  const [userAlbums, setUserAlbums] = useState<PhotoAlbumRecord[]>([]);
  const [coverPosition, setCoverPosition] = useState<string>('50% 50%');
  const [photoReactions, setPhotoReactions] = useState<PhotoReactionRecord[]>([]);
  const [photoComments, setPhotoComments] = useState<PhotoCommentRecord[]>([]);
  const [isLoadingPhotos, setIsLoadingPhotos] = useState(false);

  // Modals: Profile Media Editor, Photo Uploader, Full-Screen Photo Viewer
  const [mediaModalMode, setMediaModalMode] = useState<'avatar' | 'cover' | null>(null);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [uploadDefaultAlbumId, setUploadDefaultAlbumId] = useState<string | null>(null);
  const [viewerState, setViewerState] = useState<{
    photos: UserPhotoRecord[];
    index: number;
  } | null>(null);

  const [timelineOrientations, setTimelineOrientations] = useState<
    Record<string, 'portrait' | 'landscape'>
  >({});

  const [wallPosts, setWallPosts] = useState<ProfileWallPostRecord[]>([]);
  const [isLoadingWall, setIsLoadingWall] = useState(false);
  const [wallDraft, setWallDraft] = useState('');
  const [isPostingWall, setIsPostingWall] = useState(false);

  const [streakDays, setStreakDays] = useState(1);
  const [badgeMetrics, setBadgeMetrics] = useState<UserBadgeMetrics>(EMPTY_USER_BADGE_METRICS);
  const [badgeStatusFilter, setBadgeStatusFilter] = useState<'all' | 'unlocked' | 'in-progress'>('all');
  const [badgeCategoryFilter, setBadgeCategoryFilter] = useState<'all' | AchievementBadgeCategory>('all');

  const [qaSettings, setQaSettings] = useState<ProfileQaSettingsRecord>({
    user_id: activeProfile.user_id,
    ama_enabled: true,
    ama_prompt: 'Ask me anything anonymously!',
    updated_at: '',
  });
  const [qaQuestions, setQaQuestions] = useState<ProfileQaQuestionRecord[]>([]);
  const [isLoadingQa, setIsLoadingQa] = useState(false);
  const [qaPromptDraft, setQaPromptDraft] = useState('Ask me anything anonymously!');
  const [amaAskDraft, setAmaAskDraft] = useState('');
  const [isSendingAma, setIsSendingAma] = useState(false);
  const [answeringQuestionId, setAnsweringQuestionId] = useState<string | null>(null);
  const [answerDraftById, setAnswerDraftById] = useState<Record<string, string>>({});
  const [isSavingQa, setIsSavingQa] = useState(false);

  // Direct Timeline Post Composer state
  const [timelineDraft, setTimelineDraft] = useState('');
  const [timelineQueuedFiles, setTimelineQueuedFiles] = useState<
    Array<{ id: string; file: File; type: 'image' | 'video' | 'document'; previewUrl: string }>
  >([]);
  const [isPostingTimeline, setIsPostingTimeline] = useState(false);
  const [timelineUploadPct, setTimelineUploadPct] = useState<number | null>(null);
  const [isTimelineDragOver, setIsTimelineDragOver] = useState(false);
  const [timelinePostError, setTimelinePostError] = useState<string | null>(null);
  const timelineMediaInputRef = useRef<HTMLInputElement>(null);
  const timelineFileInputRef = useRef<HTMLInputElement>(null);
  const timelineQueuedRef = useRef(timelineQueuedFiles);
  timelineQueuedRef.current = timelineQueuedFiles;

  useEffect(() => {
    return () => {
      timelineQueuedRef.current.forEach((item) => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
    };
  }, []);

  const addTimelineFiles = (incoming: FileList | File[]) => {
    const list = Array.from(incoming);
    if (list.length === 0) return;
    setTimelinePostError(null);

    const remaining = Math.max(0, MAX_FEED_MEDIA_COUNT - timelineQueuedFiles.length);
    if (remaining === 0) {
      setTimelinePostError(`You can attach up to ${MAX_FEED_MEDIA_COUNT} files per post.`);
      return;
    }

    const accepted: Array<{
      id: string;
      file: File;
      type: 'image' | 'video' | 'document';
      previewUrl: string;
    }> = [];
    for (const file of list.slice(0, remaining)) {
      const check = validateFeedFile(file);
      if ('error' in check) {
        setTimelinePostError(check.error);
        continue;
      }
      if (check.type === 'audio') {
        setTimelinePostError('Audio attachments are supported in Messages. Upload photos, videos, or documents here.');
        continue;
      }
      const previewUrl =
        check.type === 'image' || check.type === 'video' ? URL.createObjectURL(file) : '';
      accepted.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        type: check.type,
        previewUrl,
      });
    }
    if (accepted.length > 0) {
      setTimelineQueuedFiles((prev) => [...prev, ...accepted]);
    }
  };

  const removeTimelineQueuedFile = (id: string) => {
    setTimelineQueuedFiles((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  };

  const handleSubmitTimelinePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPostingTimeline) return;
    const clean = timelineDraft.trim();
    if (!clean && timelineQueuedFiles.length === 0) {
      setTimelinePostError('Write something or attach a photo, video, or file.');
      return;
    }

    setTimelinePostError(null);
    setIsPostingTimeline(true);
    setTimelineUploadPct(timelineQueuedFiles.length > 0 ? 0 : null);

    try {
      let uploadedMedia: Awaited<ReturnType<typeof uploadFeedMediaFiles>> = [];
      if (timelineQueuedFiles.length > 0) {
        uploadedMedia = await uploadFeedMediaFiles(
          user.id,
          timelineQueuedFiles.map((q) => q.file),
          (completed, total, currentPct) => {
            if (typeof currentPct === 'number') {
              const overall = Math.round(((completed + currentPct / 100) / Math.max(1, total)) * 100);
              setTimelineUploadPct(Math.min(99, overall));
            }
          },
        );
      }

      const created = await createFeedPost({
        userId: user.id,
        authorName: displayName,
        authorAvatar: sanitizeWebsiteAvatarUrl(avatarUrl, user),
        isAnonymous: false,
        authorIsOwner: isOwner,
        authorIsVerified: isVerified,
        caption: clean,
        media: uploadedMedia,
      });

      timelineQueuedFiles.forEach((item) => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
      setTimelineQueuedFiles([]);
      setTimelineDraft('');
      setTimelineUploadPct(null);
      setPostsSubTab('timeline');
      onPostCreated?.(created);
      showToast({ type: 'success', title: 'Posted to your timeline & Feed' });
    } catch (err) {
      setTimelinePostError(err instanceof Error ? err.message : 'Failed to publish post.');
    } finally {
      setIsPostingTimeline(false);
      setTimelineUploadPct(null);
    }
  };

  const tabAnchorRef = useRef<HTMLDivElement>(null);

  async function handleCopyProfileLink() {
    const slug = activeProfile.username?.trim() || activeProfile.user_id;
    const url = `${window.location.origin}/u/${accountSlot}/apps/profile?user=${encodeURIComponent(slug)}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast({
        type: 'success',
        title: 'Profile link copied',
        message: activeProfile.username ? `@${activeProfile.username}` : activeProfile.display_name,
      });
    } catch {
      showToast({ type: 'error', title: 'Could not copy link' });
    }
  }

  const normalizedEditUsername = editUsername
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, PROFILE_USERNAME_MAX);

  const isUsernameTaken = useMemo(() => {
    if (!normalizedEditUsername) return false;
    return Object.values(membersMap).some(
      (member) =>
        member.user_id !== user.id &&
        member.username.trim().toLowerCase() === normalizedEditUsername,
    );
  }, [membersMap, normalizedEditUsername, user.id]);

  useEffect(() => {
    setIsEditing(false);
    setLocalError(null);
    setProfileTab('posts');
    setPostsSubTab('timeline');
    setAboutSubTab('overview');
  }, [activeProfile.user_id]);

  useEffect(() => {
    if (isEditing) return;
    setEditName(activeProfile.display_name);
    setEditUsername(activeProfile.username);
    setEditBio(activeProfile.bio);
    setEditLocation(activeProfile.location);
    setEditBanner(activeProfile.banner_tone);
  }, [
    isEditing,
    activeProfile.user_id,
    activeProfile.display_name,
    activeProfile.username,
    activeProfile.bio,
    activeProfile.location,
    activeProfile.banner_tone,
  ]);

  const followerIds = useMemo(
    () =>
      new Set(
        follows.filter((f) => f.following_id === activeProfile.user_id).map((f) => f.follower_id),
      ),
    [follows, activeProfile.user_id],
  );

  const followingIds = useMemo(
    () =>
      new Set(
        follows.filter((f) => f.follower_id === activeProfile.user_id).map((f) => f.following_id),
      ),
    [follows, activeProfile.user_id],
  );

  const mutualFriendIds = useMemo(() => {
    const mutual = new Set<string>();
    for (const id of followingIds) {
      if (followerIds.has(id)) mutual.add(id);
    }
    return mutual;
  }, [followingIds, followerIds]);

  const myFollowingIds = useMemo(
    () => new Set(follows.filter((f) => f.follower_id === user.id).map((f) => f.following_id)),
    [follows, user.id],
  );
  const myFollowerIds = useMemo(
    () => new Set(follows.filter((f) => f.following_id === user.id).map((f) => f.follower_id)),
    [follows, user.id],
  );

  const isViewingUserFollowedByMe = myFollowingIds.has(activeProfile.user_id);
  const doesViewingUserFollowMe = myFollowerIds.has(activeProfile.user_id);
  const isMutualWithViewer = isViewingUserFollowedByMe && doesViewingUserFollowMe;

  const userPublicPosts = useMemo(
    () =>
      feedPosts.filter(
        (p) =>
          p.user_id === activeProfile.user_id &&
          !p.is_anonymous &&
          p.author_name !== 'Anonymous' &&
          !isStoryPost(p),
      ),
    [feedPosts, activeProfile.user_id],
  );

  const hasActiveProfileStory = useMemo(() => {
    const nowMs = Date.now();
    return stories.some(
      (s) =>
        s.user_id === activeProfile.user_id &&
        Boolean(s.media_url) &&
        new Date(s.expires_at).getTime() > nowMs,
    );
  }, [stories, activeProfile.user_id]);

  // Merge user_photos + public feed post photos (without duplicates)
  const combinedPhotos = useMemo(() => {
    const knownUrls = new Set(userPhotos.map((p) => p.image_url));
    const feedImageItems: UserPhotoRecord[] = [];
    for (const post of userPublicPosts) {
      const imgs = post.media.filter((m) => m.type === 'image' && m.url);
      imgs.forEach((img, idx) => {
        if (knownUrls.has(img.url)) return;
        knownUrls.add(img.url);
        feedImageItems.push({
          id: `feed-${post.id}-${idx}`,
          user_id: post.user_id,
          image_url: img.url,
          thumbnail_url: img.url,
          storage_path: '',
          thumbnail_path: '',
          caption: post.caption || '',
          album_id: null,
          privacy: 'public',
          source: 'feed',
          feed_post_id: post.id,
          created_at: post.created_at,
          updated_at: post.created_at,
        });
      });
    }
    return [...userPhotos, ...feedImageItems].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  }, [userPhotos, userPublicPosts]);

  const reloadEngagement = useCallback(async (photoList: UserPhotoRecord[]) => {
    const dbIds = photoList.filter((p) => !p.id.startsWith('feed-')).map((p) => p.id);
    if (dbIds.length === 0) {
      setPhotoReactions([]);
      setPhotoComments([]);
      return;
    }
    const eng = await fetchPhotoEngagement(dbIds);
    setPhotoReactions(eng.reactions);
    setPhotoComments(eng.comments);
  }, []);

  const loadPhotosAlbumsMedia = useCallback(async () => {
    setIsLoadingPhotos(true);
    try {
      const [photosList, albumsList, mediaRec] = await Promise.all([
        fetchUserPhotos(activeProfile.user_id, user.id, isMutualWithViewer),
        fetchUserAlbums(activeProfile.user_id, user.id, isMutualWithViewer),
        fetchProfileMediaRecord(activeProfile.user_id),
      ]);
      setUserPhotos(photosList);
      setUserAlbums(albumsList);
      setCoverPosition(mediaRec?.cover_position || '50% 50%');
      await reloadEngagement(photosList);
    } finally {
      setIsLoadingPhotos(false);
    }
  }, [activeProfile.user_id, user.id, isMutualWithViewer, reloadEngagement]);

  useEffect(() => {
    void loadPhotosAlbumsMedia();
    const unsub = subscribeToPhotosAndAlbums(activeProfile.user_id, () => {
      void loadPhotosAlbumsMedia();
    });
    return unsub;
  }, [activeProfile.user_id, loadPhotosAlbumsMedia]);

  const onThisDayMemories = useMemo(() => {
    const now = new Date();
    const todayMonth = now.getMonth();
    const todayDate = now.getDate();
    const todayYear = now.getFullYear();

    return userPublicPosts
      .filter((p) => {
        if (!p.created_at) return false;
        const d = new Date(p.created_at);
        const ageDays = (now.getTime() - d.getTime()) / 86400000;
        const sameYearDate =
          d.getFullYear() < todayYear &&
          d.getMonth() === todayMonth &&
          d.getDate() === todayDate;
        const sameMonthDay = ageDays >= 20 && d.getDate() === todayDate;
        return sameYearDate || sameMonthDay;
      })
      .slice(0, 3);
  }, [userPublicPosts]);

  useEffect(() => {
    let active = true;
    setIsLoadingWall(true);
    setIsLoadingQa(true);

    const streak = recordAndGetDailyStreak(activeProfile.user_id);
    setStreakDays(streak);

    const unsubMetrics = subscribeToRealtimeBadgeMetrics(activeProfile.user_id, (metrics) => {
      if (!active) return;
      setBadgeMetrics(metrics);
      setStreakDays(recordAndGetDailyStreak(activeProfile.user_id));
    });

    void fetchProfileWallPosts(activeProfile.user_id)
      .then((rows) => {
        if (active) setWallPosts(rows);
      })
      .finally(() => {
        if (active) setIsLoadingWall(false);
      });

    void fetchProfileQaData(activeProfile.user_id, user.id)
      .then((res) => {
        if (!active) return;
        setQaSettings(res.settings);
        setQaPromptDraft(res.settings.ama_prompt);
        setQaQuestions(res.questions);
      })
      .finally(() => {
        if (active) setIsLoadingQa(false);
      });

    return () => {
      active = false;
      unsubMetrics();
    };
  }, [activeProfile.user_id, user.id]);

  const userCommentsCount = useMemo(
    () =>
      feedComments.filter(
        (c) => c.user_id === activeProfile.user_id && !c.is_anonymous,
      ).length,
    [feedComments, activeProfile.user_id],
  );

  const userReactionsCount = useMemo(
    () => feedReactions.filter((r) => r.user_id === activeProfile.user_id).length,
    [feedReactions, activeProfile.user_id],
  );

  const userStoriesCount = useMemo(
    () => stories.filter((s) => s.user_id === activeProfile.user_id).length,
    [stories, activeProfile.user_id],
  );

  const achievementBadges = useMemo(
    () =>
      buildAchievementBadges({
        feedPostsCount: userPublicPosts.length,
        streakDays,
        metrics: badgeMetrics,
        followersCount: followerIds.size,
        followingCount: followingIds.size,
        commentsCount: userCommentsCount,
        reactionsCount: userReactionsCount,
        storiesCount: userStoriesCount,
      }),
    [
      userPublicPosts.length,
      streakDays,
      badgeMetrics,
      followerIds.size,
      followingIds.size,
      userCommentsCount,
      userReactionsCount,
      userStoriesCount,
    ],
  );

  const unlockedBadgesCount = useMemo(
    () => achievementBadges.filter((b) => b.unlocked).length,
    [achievementBadges],
  );

  const milestoneSummary = useMemo(
    () => computeMilestoneLevelSummary(achievementBadges),
    [achievementBadges],
  );

  const closestMilestones = useMemo(() => {
    return achievementBadges
      .filter((b) => !b.unlocked)
      .map((b) => ({
        badge: b,
        pct: b.progressCurrent / Math.max(1, b.progressTarget),
      }))
      .sort((a, b) => b.pct - a.pct || a.badge.xp - b.badge.xp)
      .slice(0, 3)
      .map((item) => item.badge);
  }, [achievementBadges]);

  const filteredBadges = useMemo(() => {
    return achievementBadges.filter((b) => {
      if (badgeStatusFilter === 'unlocked' && !b.unlocked) return false;
      if (badgeStatusFilter === 'in-progress' && b.unlocked) return false;
      if (badgeCategoryFilter !== 'all' && b.category !== badgeCategoryFilter) return false;
      return true;
    });
  }, [achievementBadges, badgeStatusFilter, badgeCategoryFilter]);

  const canWriteOnWall = !isProfileBlocked && (isOwnProfile || isMutualWithViewer);

  async function renderQaStoryImageFile(question: string, answer: string): Promise<File | null> {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 720;
      canvas.height = 1280;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      const grad = ctx.createLinearGradient(0, 0, 720, 1280);
      grad.addColorStop(0, '#4C0519');
      grad.addColorStop(0.55, '#881337');
      grad.addColorStop(1, '#1C1014');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 720, 1280);

      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(56, 220, 608, 820);

      ctx.fillStyle = '#F6DF8D';
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText('ONEWALL · ANONYMOUS Q&A', 96, 290);

      const drawWrapped = (
        text: string,
        x: number,
        startY: number,
        maxW: number,
        lineH: number,
        maxLines: number,
        color: string,
        font: string,
      ) => {
        ctx.fillStyle = color;
        ctx.font = font;
        const words = text.split(/\s+/);
        let line = '';
        let y = startY;
        let lineCount = 0;
        for (let i = 0; i < words.length; i += 1) {
          const test = line ? `${line} ${words[i]}` : words[i];
          if (ctx.measureText(test).width > maxW && line) {
            ctx.fillText(line, x, y);
            line = words[i];
            y += lineH;
            lineCount += 1;
            if (lineCount >= maxLines) break;
          } else {
            line = test;
          }
        }
        if (line && lineCount < maxLines) {
          ctx.fillText(line, x, y);
        }
        return y + lineH;
      };

      const afterQ = drawWrapped(
        `"${question}"`,
        96,
        370,
        528,
        44,
        5,
        '#FFFFFF',
        'bold 34px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
      );
      drawWrapped(
        answer,
        96,
        Math.max(afterQ + 60, 630),
        528,
        42,
        8,
        '#FCE7F3',
        '500 30px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
      );

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png'),
      );
      if (!blob) return null;
      return new File([blob], `onewall-ama-${Date.now()}.png`, { type: 'image/png' });
    } catch {
      return null;
    }
  }

  async function handleSubmitWallPost(e: React.FormEvent) {
    e.preventDefault();
    if (!canWriteOnWall || !wallDraft.trim() || isPostingWall) return;
    setIsPostingWall(true);
    try {
      const created = await createProfileWallPost({
        targetUserId: activeProfile.user_id,
        authorId: user.id,
        authorName: displayName,
        authorAvatar: sanitizeWebsiteAvatarUrl(avatarUrl, user),
        body: wallDraft,
      });
      setWallPosts((prev) => [created, ...prev]);
      setWallDraft('');
      showToast({ type: 'success', title: 'Posted on Profile Wall' });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Could not post on wall',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsPostingWall(false);
    }
  }

  async function handleToggleAmaSetting(nextEnabled: boolean, nextPrompt?: string) {
    if (!isOwnProfile || isSavingQa) return;
    setIsSavingQa(true);
    try {
      const saved = await updateProfileQaSettings({
        userId: user.id,
        amaEnabled: nextEnabled,
        amaPrompt: nextPrompt ?? qaPromptDraft,
      });
      setQaSettings(saved);
      showToast({
        type: 'success',
        title: saved.ama_enabled ? 'Anonymous Q&A enabled' : 'Anonymous Q&A paused',
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Could not update Q&A settings',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsSavingQa(false);
    }
  }

  async function handleSendAmaQuestion(e: React.FormEvent) {
    e.preventDefault();
    if (!amaAskDraft.trim() || isSendingAma) return;
    setIsSendingAma(true);
    try {
      const created = await sendAnonymousQaQuestion({
        targetUserId: activeProfile.user_id,
        senderId: user.id,
        questionText: amaAskDraft,
      });
      if (isOwnProfile) {
        setQaQuestions((prev) => [created, ...prev]);
      }
      setAmaAskDraft('');
      showToast({
        type: 'success',
        title: 'Anonymous question sent',
        message: `${activeProfile.display_name} will see your question in their AMA inbox.`,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Could not send question',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsSendingAma(false);
    }
  }

  async function handleAnswerAma(
    question: ProfileQaQuestionRecord,
    publishTarget: 'profile' | 'feed' | 'story',
  ) {
    const answerText = (answerDraftById[question.id] ?? question.answer_text ?? '').trim();
    if (!answerText || !isOwnProfile || answeringQuestionId) return;
    setAnsweringQuestionId(question.id);
    try {
      const updated = await answerQaQuestion({
        questionId: question.id,
        targetUserId: user.id,
        answerText,
        publishedTo: publishTarget,
      });
      if (updated) {
        setQaQuestions((prev) => prev.map((q) => (q.id === question.id ? updated : q)));
      }

      if (publishTarget === 'feed') {
        const postCaption = `Anonymous Q&A\n"${question.question_text}"\n\nAnswer: ${answerText}`;
        const createdPost = await createFeedPost({
          userId: user.id,
          authorName: displayName,
          authorAvatar: sanitizeWebsiteAvatarUrl(avatarUrl, user),
          isAnonymous: false,
          authorIsOwner: isOwner,
          authorIsVerified: isVerified,
          caption: postCaption,
          media: [],
        });
        onPostCreated?.(createdPost);
        showToast({ type: 'success', title: 'AMA Answer published to Feed' });
      } else if (publishTarget === 'story') {
        const storyFile = await renderQaStoryImageFile(question.question_text, answerText);
        if (storyFile) {
          const uploaded = await uploadFeedMediaFiles(user.id, [storyFile]);
          const createdStory = await createUserStory({
            userId: user.id,
            authorName: displayName,
            authorAvatar: sanitizeWebsiteAvatarUrl(avatarUrl, user),
            authorIsOwner: isOwner,
            authorIsVerified: isVerified,
            mediaUrl: uploaded[0].url,
            mediaPath: uploaded[0].path,
            caption: `Q: ${question.question_text.slice(0, 80)} — ${answerText.slice(0, 100)}`,
            bgTone: 'crimson',
          });
          onStoryCreated?.(createdStory);
          showToast({ type: 'success', title: 'AMA Answer shared to My Story (24h)' });
        } else {
          showToast({ type: 'success', title: 'AMA Answer saved on your Profile' });
        }
      } else {
        showToast({ type: 'success', title: 'AMA Answer saved to Profile' });
      }
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Could not publish answer',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setAnsweringQuestionId(null);
    }
  }

  async function handleQuickSetPhotoAsMedia(targetMode: 'avatar' | 'cover', photo: UserPhotoRecord) {
    if (!isOwnProfile) return;
    try {
      const permanentUrl = await ensurePermanentPublicProfileMediaUrl({
        userId: user.id,
        url: photo.image_url,
        kind: targetMode,
        storagePath: photo.storage_path || undefined,
      });
      const nextPos = targetMode === 'cover' ? '50% 50%' : coverPosition;
      await upsertProfileMediaRecord({
        userId: user.id,
        profilePictureUrl: targetMode === 'avatar' ? permanentUrl : resolvedAvatarUrl,
        coverPhotoUrl: targetMode === 'cover' ? permanentUrl : resolvedCoverUrl,
        coverPosition: nextPos,
      });
      const res = await updateOwnProfileMedia({
        userId: user.id,
        currentProfile: {
          display_name: activeProfile.display_name,
          username: activeProfile.username,
          bio: activeProfile.bio,
          location: activeProfile.location,
          avatar_url: resolvedAvatarUrl,
          cover_url: resolvedCoverUrl,
          banner_tone: activeProfile.banner_tone,
          name_changed_at: resolvedNameChangedAt,
          is_owner: isOwner,
          is_verified: isVerified,
        },
        avatarUrl: targetMode === 'avatar' ? permanentUrl : undefined,
        coverUrl: targetMode === 'cover' ? permanentUrl : undefined,
      });
      if (targetMode === 'cover') setCoverPosition(nextPos);
      onProfileSaved(res.profile);
      if (res.updatedUser) onUserUpdated?.(res.updatedUser);
      showToast({
        type: 'success',
        title: targetMode === 'avatar' ? 'Profile picture updated' : 'Cover photo updated',
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Could not update photo',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  }

  const friendsMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return Object.values(membersMap)
      .filter((member) => {
        if (member.user_id === activeProfile.user_id) return false;
        if (!mutualFriendIds.has(member.user_id)) return false;

        if (!q) return true;
        return (
          member.display_name.toLowerCase().includes(q) ||
          member.username.toLowerCase().includes(q) ||
          member.bio.toLowerCase().includes(q) ||
          member.location.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.is_online !== b.is_online) return a.is_online ? -1 : 1;
        return a.display_name.localeCompare(b.display_name);
      });
  }, [membersMap, memberSearch, mutualFriendIds, activeProfile.user_id]);

  const followerMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return Object.values(membersMap)
      .filter((member) => {
        if (member.user_id === activeProfile.user_id) return false;
        if (!followerIds.has(member.user_id)) return false;

        if (!q) return true;
        return (
          member.display_name.toLowerCase().includes(q) ||
          member.username.toLowerCase().includes(q) ||
          member.bio.toLowerCase().includes(q) ||
          member.location.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.is_online !== b.is_online) return a.is_online ? -1 : 1;
        if (a.is_owner !== b.is_owner) return a.is_owner ? -1 : 1;
        return a.display_name.localeCompare(b.display_name);
      });
  }, [membersMap, memberSearch, followerIds, activeProfile.user_id]);

  const followingMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return Object.values(membersMap)
      .filter((member) => {
        if (member.user_id === activeProfile.user_id) return false;
        if (!followingIds.has(member.user_id)) return false;

        if (!q) return true;
        return (
          member.display_name.toLowerCase().includes(q) ||
          member.username.toLowerCase().includes(q) ||
          member.bio.toLowerCase().includes(q) ||
          member.location.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.is_online !== b.is_online) return a.is_online ? -1 : 1;
        if (a.is_owner !== b.is_owner) return a.is_owner ? -1 : 1;
        return a.display_name.localeCompare(b.display_name);
      });
  }, [membersMap, memberSearch, followingIds, activeProfile.user_id]);

  const directoryMembers =
    directoryTab === 'friends'
      ? friendsMembers
      : directoryTab === 'followers'
        ? followerMembers
        : followingMembers;

  async function handleToggleFollow(targetId: string) {
    if (targetId === user.id || busyFollowUserId) return;
    setBusyFollowUserId(targetId);
    setLocalError(null);
    const alreadyFollowing = myFollowingIds.has(targetId);
    const targetFollowsMe = myFollowerIds.has(targetId);

    try {
      if (alreadyFollowing) {
        await unfollowUser(user.id, targetId);
      } else {
        await followUser({
          followerId: user.id,
          followingId: targetId,
          followerName: displayName,
          followerAvatar: sanitizeWebsiteAvatarUrl(avatarUrl, user),
          isTargetAlreadyFollowingBack: targetFollowsMe,
        });
      }
      onFollowChanged();
      showToast({
        type: alreadyFollowing ? 'info' : 'success',
        title: alreadyFollowing ? 'Unfollowed member' : 'Now following',
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'SocialSetupError') {
        onServiceError(err);
      } else {
        setLocalError(err instanceof Error ? err.message : 'Could not update connection.');
      }
    } finally {
      setBusyFollowUserId(null);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!isOwnProfile || isSavingProfile) return;
    if (isUsernameTaken) {
      setLocalError('Sorry, this username is already taken.');
      return;
    }
    setIsSavingProfile(true);
    setLocalError(null);
    setSaveSuccess(false);

    try {
      const res = await updateOwnProfile({
        userId: user.id,
        displayName: editName,
        previousDisplayName: activeProfile.display_name,
        previousNameChangedAt: resolvedNameChangedAt,
        username: editUsername,
        bio: editBio,
        location: editLocation,
        avatarUrl: resolvedAvatarUrl,
        coverUrl: resolvedCoverUrl,
        bannerTone: editBanner,
        isOwner,
        isVerified,
      });
      onProfileSaved(res.profile);
      if (res.updatedUser) {
        onUserUpdated?.(res.updatedUser);
      }
      setIsEditing(false);
      setSaveSuccess(true);
      showToast({ type: 'success', title: 'Profile saved' });
      window.setTimeout(() => setSaveSuccess(false), 2500);
    } catch (err) {
      if (err instanceof Error && err.name === 'SocialSetupError') {
        onServiceError(err);
      } else {
        setLocalError(err instanceof Error ? err.message : 'Failed to save profile.');
      }
    } finally {
      setIsSavingProfile(false);
    }
  }

  if (setupReason !== null) {
    return (
      <SocialSetupCard
        reason={setupReason}
        featureName="User Profiles & Connections"
        isOwner={isOwner}
        onRetry={onRetrySetup}
      />
    );
  }

  const resolvedOwner =
    activeProfile.is_owner || Boolean(verificationMap[activeProfile.user_id]?.is_owner);
  const resolvedDeveloper =
    Boolean(activeProfile.is_developer) ||
    Boolean(verificationMap[activeProfile.user_id]?.is_developer) ||
    developerUserIds.includes(activeProfile.user_id) ||
    (isOwnProfile && isDeveloper);
  const resolvedVerified =
    activeProfile.is_verified || Boolean(verificationMap[activeProfile.user_id]?.is_verified);

  function openSingleImageInViewer(url: string, caption: string, feedPostId?: string | null) {
    const idx = combinedPhotos.findIndex((p) => p.image_url === url);
    if (idx >= 0) {
      setViewerState({ photos: combinedPhotos, index: idx });
      return;
    }
    setViewerState({
      photos: [
        {
          id: `temp-${Date.now()}`,
          user_id: activeProfile.user_id,
          image_url: url,
          thumbnail_url: url,
          storage_path: '',
          thumbnail_path: '',
          caption,
          album_id: null,
          privacy: 'public',
          source: feedPostId ? 'feed' : 'gallery',
          feed_post_id: feedPostId ?? null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ],
      index: 0,
    });
  }

  function renderEditProfileForm() {
    if (!isOwnProfile) return null;
    return (
      <form onSubmit={handleSaveProfile} className="space-y-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <div className="flex items-center justify-between gap-1 mb-1">
              <label className="block text-xs font-medium text-[#5C434B] dark:text-zinc-300">
                Display Name
              </label>
              {!nameCooldown.canChange && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  <Lock className="w-3 h-3" aria-hidden="true" />
                  <span>{nameCooldown.daysRemaining}d lock</span>
                </span>
              )}
            </div>
            <input
              type="text"
              required
              disabled={!nameCooldown.canChange}
              maxLength={PROFILE_DISPLAY_NAME_MAX}
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full px-3 py-2 text-sm glass-input text-[#1C1014] dark:text-zinc-100 rounded-xl focus:border-[#881337] dark:focus:border-rose-400 focus:outline-none disabled:opacity-65 disabled:cursor-not-allowed"
            />
            <p className="mt-1 text-[11px] text-[#6B5058] dark:text-zinc-400 leading-snug">
              {nameCooldown.canChange
                ? `Changing your name locks it for ${NAME_CHANGE_COOLDOWN_DAYS} days.`
                : `You can change your name again on ${
                    nameCooldown.nextAllowedDate
                      ? formatDate(nameCooldown.nextAllowedDate.toISOString())
                      : 'later'
                  } (${nameCooldown.daysRemaining} day${nameCooldown.daysRemaining === 1 ? '' : 's'} left).`}
            </p>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5C434B] dark:text-zinc-300 mb-1">
              Username
            </label>
            <input
              type="text"
              maxLength={PROFILE_USERNAME_MAX}
              value={editUsername}
              onChange={(e) => setEditUsername(e.target.value)}
              placeholder="e.g. alex_onewall"
              className={`w-full px-3 py-2 text-sm font-mono glass-input text-[#1C1014] dark:text-zinc-100 rounded-xl focus:outline-none ${
                isUsernameTaken
                  ? 'border-red-400 focus:border-red-600'
                  : 'focus:border-[#881337] dark:focus:border-rose-400'
              }`}
            />
            {isUsernameTaken && (
              <p className="mt-1 text-[11px] font-medium text-red-600 dark:text-red-400">
                Sorry, this username is already taken.
              </p>
            )}
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#5C434B] dark:text-zinc-300 mb-1">
            Bio ({editBio.length}/{PROFILE_BIO_MAX})
          </label>
          <textarea
            rows={3}
            maxLength={PROFILE_BIO_MAX}
            value={editBio}
            onChange={(e) => setEditBio(e.target.value)}
            placeholder="Tell the ONEWALL community a bit about yourself..."
            className="w-full px-3 py-2 text-sm glass-input text-[#1C1014] dark:text-zinc-100 rounded-xl focus:border-[#881337] dark:focus:border-rose-400 focus:outline-none resize-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#5C434B] dark:text-zinc-300 mb-1">
              Campus / Location / Role
            </label>
            <input
              type="text"
              maxLength={PROFILE_LOCATION_MAX}
              value={editLocation}
              onChange={(e) => setEditLocation(e.target.value)}
              placeholder="e.g. Engineering Bldg · Manila"
              className="w-full px-3 py-2 text-sm glass-input text-[#1C1014] dark:text-zinc-100 rounded-xl focus:border-[#881337] dark:focus:border-rose-400 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#5C434B] dark:text-zinc-300 mb-1">
              Cover Theme
            </label>
            <div className="grid grid-cols-4 gap-1.5">
              {(['maroon', 'rosewood', 'obsidian', 'crimson'] as const).map((tone) => (
                <button
                  key={tone}
                  type="button"
                  onClick={() => setEditBanner(tone)}
                  className={`py-2 px-1.5 text-[11px] font-medium rounded-lg border transition-all cursor-pointer ${
                    editBanner === tone
                      ? 'border-[#881337] dark:border-rose-400 bg-[#881337]/12 dark:bg-rose-500/15 text-[#4C0519] dark:text-rose-200 font-semibold backdrop-blur-md'
                      : 'glass-subtle text-[#5C434B] dark:text-zinc-300 hover:bg-white/75 dark:hover:bg-zinc-800/75'
                  }`}
                >
                  {BANNER_LABELS[tone].split(' ')[0]}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => setMediaModalMode('avatar')}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#4C0519] dark:text-rose-200 glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 rounded-xl cursor-pointer transition-colors"
          >
            <Camera className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
            <span>Change Profile Photo</span>
          </button>
          <button
            type="button"
            onClick={() => setMediaModalMode('cover')}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#4C0519] dark:text-rose-200 glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 rounded-xl cursor-pointer transition-colors"
          >
            <ImageIcon className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
            <span>Change Cover Photo</span>
          </button>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setIsEditing(false)}
            className="px-4 py-2 text-xs font-medium text-[#5C434B] dark:text-zinc-300 glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 rounded-xl cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSavingProfile || !editName.trim() || isUsernameTaken}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] rounded-xl cursor-pointer disabled:opacity-60"
          >
            {isSavingProfile && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
            <span>Save Profile</span>
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-x-none touch-pan-y bg-transparent text-[#1C1014] dark:text-zinc-100">
      {(errorBanner || localError) && (
        <div className="w-full px-4 sm:px-6 lg:px-8 pt-4">
          <div
            role="alert"
            className="flex items-start gap-2.5 px-4 py-3 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-xl text-sm text-red-700 dark:text-red-300"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{localError || errorBanner}</span>
          </div>
        </div>
      )}

      {/* Facebook-Style Profile Header: 16:9 Cover Photo + Overlapping Avatar + Navigation Tabs */}
      <section className="overflow-x-hidden bg-white/75 dark:bg-zinc-900/70 backdrop-blur-xl border-b border-black/[0.06] dark:border-white/[0.08] shadow-[0_4px_20px_-6px_rgba(15,23,42,0.06)]">
        <div className="max-w-7xl mx-auto">
          {/* Responsive 16:9 Cover Photo Container */}
          <div
            onClick={
              isOwnProfile
                ? () => setMediaModalMode('cover')
                : resolvedCoverUrl
                  ? () =>
                      openSingleImageInViewer(
                        resolvedCoverUrl,
                        `${activeProfile.display_name}'s Cover Photo`,
                      )
                  : undefined
            }
            role={isOwnProfile || resolvedCoverUrl ? 'button' : undefined}
            tabIndex={isOwnProfile || resolvedCoverUrl ? 0 : undefined}
            onKeyDown={
              isOwnProfile
                ? (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setMediaModalMode('cover');
                    }
                  }
                : resolvedCoverUrl
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openSingleImageInViewer(
                          resolvedCoverUrl,
                          `${activeProfile.display_name}'s Cover Photo`,
                        );
                      }
                    }
                  : undefined
            }
            aria-label={
              isOwnProfile
                ? 'Change cover photo'
                : resolvedCoverUrl
                  ? `View ${activeProfile.display_name}'s cover photo`
                  : undefined
            }
            className={`group aspect-[16/9] max-h-[200px] sm:max-h-[280px] lg:max-h-[340px] w-full bg-gradient-to-r ${BANNER_GRADIENTS[activeProfile.banner_tone]} relative z-0 overflow-hidden px-3 sm:px-7 py-3 sm:py-4 flex flex-wrap items-start justify-between content-between gap-2 sm:rounded-b-2xl ${
              isOwnProfile ? 'cursor-pointer' : resolvedCoverUrl ? 'cursor-zoom-in' : ''
            }`}
          >
            {resolvedCoverUrl && !coverFailed && (
              <>
                {!coverLoaded && (
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-black/15 animate-pulse pointer-events-none"
                  />
                )}
                <img
                  ref={coverImgRef}
                  src={resolvedCoverUrl}
                  alt={`${activeProfile.display_name} cover`}
                  referrerPolicy="no-referrer"
                  loading="eager"
                  decoding="async"
                  fetchPriority="high"
                  onLoad={() => setCoverLoaded(true)}
                  onError={() => setCoverFailed(true)}
                  style={{ objectPosition: coverPosition }}
                  className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-200 ${
                    coverLoaded ? 'opacity-100' : 'opacity-0'
                  }`}
                />
              </>
            )}
            {resolvedCoverUrl && !coverFailed && (
              <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-transparent to-black/40 pointer-events-none" />
            )}

            <div className="relative z-10 inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-mono text-white bg-zinc-950/65 backdrop-blur-md border border-white/20 px-2.5 py-1.5 rounded-lg shadow-sm shrink-0">
              {activeProfile.is_online ? (
                <>
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  <span>Online now</span>
                </>
              ) : (
                <>
                  <Globe2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="sm:hidden">Member</span>
                  <span className="hidden sm:inline">ONEWALL Member</span>
                </>
              )}
            </div>

            {isOwnProfile ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMediaModalMode('cover');
                }}
                className="relative z-10 inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 min-h-[40px] text-xs sm:text-sm font-semibold glass-icon-overlay rounded-xl cursor-pointer shadow-md shrink-0"
              >
                <Camera className="w-4 h-4 text-rose-300" aria-hidden="true" />
                <span className="sm:hidden">{resolvedCoverUrl ? 'Edit Cover' : 'Add Cover'}</span>
                <span className="hidden sm:inline">{resolvedCoverUrl ? 'Change Cover Photo' : 'Add Cover Photo'}</span>
              </button>
            ) : (
              <div className="relative z-10 flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
                {resolvedCoverUrl && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openSingleImageInViewer(
                        resolvedCoverUrl,
                        `${activeProfile.display_name}'s Cover Photo`,
                      );
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 min-h-[38px] text-xs sm:text-sm font-semibold glass-icon-overlay rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <ImageIcon className="w-4 h-4" aria-hidden="true" />
                    <span className="hidden min-[380px]:inline">View Cover</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectUser(user.id);
                  }}
                  className="px-3 sm:px-3.5 py-1.5 min-h-[38px] text-xs sm:text-sm font-semibold text-[#4C0519] bg-white/90 hover:bg-white backdrop-blur-md border border-white/70 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-md"
                >
                  <span className="sm:hidden">My Profile</span>
                  <span className="hidden sm:inline">Back to My Profile</span>
                </button>
              </div>
            )}
          </div>

          {/* Profile Avatar & Primary Info */}
          <div className="relative z-10 px-4 sm:px-7 pb-4">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div className="flex flex-col sm:flex-row sm:items-end gap-4 min-w-0">
                <div
                  className={`relative z-10 -mt-14 sm:-mt-16 w-28 h-28 sm:w-36 sm:h-36 shrink-0 rounded-full ${
                    hasActiveProfileStory ? 'p-[3px] ig-story-ring shadow-md' : ''
                  }`}
                >
                  {isOwnProfile ? (
                    <button
                      type="button"
                      onClick={() => setMediaModalMode('avatar')}
                      aria-label="Change profile picture"
                      title="Click to change profile picture"
                      className="group relative w-full h-full rounded-full overflow-hidden border-4 border-white dark:border-zinc-900 bg-white shadow-md cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#881337]"
                    >
                      <UserAvatar
                        src={resolvedAvatarUrl}
                        name={activeProfile.display_name}
                        user={user}
                        loading="eager"
                        fetchPriority="high"
                        className="w-full h-full"
                        initialsClassName="text-3xl font-serif font-semibold"
                      />
                      <span className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-semibold gap-1">
                        <Camera className="w-4 h-4" aria-hidden="true" />
                        <span>Change</span>
                      </span>
                    </button>
                  ) : resolvedAvatarUrl && profileAvatarLoadedOk ? (
                    <button
                      type="button"
                      onClick={() =>
                        openSingleImageInViewer(
                          resolvedAvatarUrl,
                          `${activeProfile.display_name}'s Profile Picture`,
                        )
                      }
                      aria-label={`View ${activeProfile.display_name}'s profile picture`}
                      title="Click to view profile picture"
                      className="w-full h-full rounded-full overflow-hidden border-4 border-white dark:border-zinc-900 bg-white shadow-md cursor-zoom-in focus:outline-none focus-visible:ring-2 focus-visible:ring-[#881337]"
                    >
                      <UserAvatar
                        src={resolvedAvatarUrl}
                        name={activeProfile.display_name}
                        loading="eager"
                        fetchPriority="high"
                        className="w-full h-full"
                        initialsClassName="text-3xl font-serif font-semibold"
                        onImageStatusChange={setProfileAvatarLoadedOk}
                      />
                    </button>
                  ) : (
                    <div className="w-full h-full rounded-full bg-gradient-to-br from-[#580B1F] to-[#9F1239] text-white text-3xl font-serif font-semibold flex items-center justify-center border-4 border-white dark:border-zinc-900 shadow-md">
                      {getInitials(activeProfile.display_name)}
                    </div>
                  )}

                  {isOwnProfile && (
                    <button
                      type="button"
                      onClick={() => setMediaModalMode('avatar')}
                      aria-label="Edit profile picture"
                      className="absolute bottom-1 right-1 w-9 h-9 rounded-full glass-icon-overlay border-2! border-white! dark:border-zinc-900! flex items-center justify-center cursor-pointer"
                    >
                      <Camera className="w-4 h-4 text-white" aria-hidden="true" />
                    </button>
                  )}
                </div>

                <div className="min-w-0 pb-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h1 className="text-2xl sm:text-3xl font-bold text-[#1C1014] dark:text-zinc-100 leading-tight break-words">
                      {activeProfile.display_name}
                    </h1>
                    <UserBadges
                      isOwner={resolvedOwner}
                      isDeveloper={resolvedDeveloper}
                      isVerified={resolvedVerified}
                    />
                  </div>
                  {activeProfile.bio.trim() ? (
                    <p className="mt-1.5 text-[14.5px] sm:text-[15px] text-[#2D141B] dark:text-zinc-200 leading-relaxed max-w-2xl break-words">
                      <RichTextWithMentions
                        text={activeProfile.bio.trim()}
                        membersMap={membersMap}
                        onOpenProfile={onSelectUser}
                      />
                    </p>
                  ) : (
                    isOwnProfile &&
                    canEditProfile && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsEditing(true);
                          if (profileTab !== 'posts' && profileTab !== 'about') {
                            setProfileTab('posts');
                          }
                        }}
                        className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[#881337] dark:text-rose-300 hover:underline cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Add bio</span>
                      </button>
                    )
                  )}
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm font-medium text-[#5C434B] dark:text-zinc-400">
                    <button
                      type="button"
                      onClick={() => {
                        setDirectoryTab('friends');
                        setProfileTab('friends');
                      }}
                      className="hover:text-[#881337] dark:hover:text-rose-400 hover:underline cursor-pointer tabular-nums"
                    >
                      {mutualFriendIds.size} friends
                    </button>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => {
                        setDirectoryTab('followers');
                        setProfileTab('friends');
                      }}
                      className="hover:text-[#881337] dark:hover:text-rose-400 hover:underline cursor-pointer tabular-nums"
                    >
                      {followerIds.size} followers
                    </button>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => {
                        setDirectoryTab('following');
                        setProfileTab('friends');
                      }}
                      className="hover:text-[#881337] dark:hover:text-rose-400 hover:underline cursor-pointer tabular-nums"
                    >
                      {followingIds.size} following
                    </button>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => setProfileTab('photos')}
                      className="hover:text-[#881337] dark:hover:text-rose-400 hover:underline cursor-pointer tabular-nums"
                    >
                      {combinedPhotos.length} photos
                    </button>
                    {!isOwnProfile && isMutualWithViewer && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-[#881337] dark:text-rose-400 font-semibold">
                          <HeartHandshake className="w-4 h-4" aria-hidden="true" />
                          <span>Mutual Friends</span>
                        </span>
                      </>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setProfileTab('about');
                        setAboutSubTab('badges');
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 text-xs font-semibold text-[#1C1014] dark:text-zinc-100 cursor-pointer transition-colors"
                    >
                      <OnewallMilestoneCrest className="w-4 h-4 text-amber-500" />
                      <span>
                        Lv. {milestoneSummary.level} · {milestoneSummary.rankTitle}
                      </span>
                      <span className="text-[#881337] dark:text-rose-300 font-mono tabular-nums">
                        ({unlockedBadgesCount}/{achievementBadges.length})
                      </span>
                    </button>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg glass-subtle text-xs font-mono font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                      <Flame className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
                      <span>{streakDays}d streak</span>
                    </span>
                  </div>
                </div>
              </div>

              {/* Profile Primary Action Buttons */}
              <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto lg:shrink-0 pb-1">
                {isOwnProfile ? (
                  <>
                    {canUseStories && (
                      <button
                        type="button"
                        onClick={() => setIsStoryArchiveOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[42px] text-sm font-semibold text-[#4C0519] dark:text-rose-300 glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <History className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                        <span>Story Archive</span>
                      </button>
                    )}
                    {canEditProfile && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsEditing((prev) => !prev);
                          if (profileTab !== 'posts' && profileTab !== 'about') {
                            setProfileTab('about');
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[42px] text-sm font-semibold text-[#1C1014] dark:text-zinc-100 glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {isEditing ? (
                          <>
                            <X className="w-4 h-4" aria-hidden="true" />
                            <span>Cancel Edit</span>
                          </>
                        ) : (
                          <>
                            <Edit3 className="w-4 h-4" aria-hidden="true" />
                            <span>Edit Profile</span>
                          </>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleCopyProfileLink()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[42px] text-sm font-semibold text-[#4C0519] dark:text-rose-300 glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Share2 className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                      <span>Copy link</span>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={busyFollowUserId === activeProfile.user_id || isProfileBlocked}
                      onClick={() => void handleToggleFollow(activeProfile.user_id)}
                      className={`inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[42px] text-sm font-semibold rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                        isViewingUserFollowedByMe
                          ? 'glass-subtle text-[#4C0519] dark:text-rose-300 hover:bg-red-500/12 hover:text-red-700 dark:hover:text-red-300 hover:border-red-400/30'
                          : 'bg-[#881337] text-white hover:bg-[#6D102A]'
                      }`}
                    >
                      {busyFollowUserId === activeProfile.user_id ? (
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      ) : isViewingUserFollowedByMe ? (
                        <UserCheck className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <UserPlus className="w-4 h-4" aria-hidden="true" />
                      )}
                      <span>
                        {isMutualWithViewer
                          ? 'Friends'
                          : isViewingUserFollowedByMe
                            ? 'Following'
                            : doesViewingUserFollowMe
                              ? 'Follow Back'
                              : 'Add Friend'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={isProfileBlocked}
                      onClick={() => onStartPrivateMessage(activeProfile.user_id)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[42px] text-sm font-semibold text-white bg-[#2D141B] dark:bg-zinc-800 hover:bg-[#4C0519] dark:hover:bg-zinc-700 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <MessageSquare className="w-4 h-4" aria-hidden="true" />
                      <span>Message</span>
                    </button>

                    {onStartPrivateCall && canUseCalls && !isProfileBlocked && (
                      <>
                        <button
                          type="button"
                          onClick={() => onStartPrivateCall(activeProfile, false)}
                          title="Private Voice Call"
                          className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[42px] text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <PhoneCall className="w-4 h-4" aria-hidden="true" />
                          <span>Call</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onStartPrivateCall(activeProfile, true)}
                          title="Private Video Call"
                          className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[42px] text-sm font-semibold text-white bg-[#881337] hover:bg-[#6D102A] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Video className="w-4 h-4" aria-hidden="true" />
                          <span>Video</span>
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => void handleCopyProfileLink()}
                      title="Copy profile link"
                      aria-label="Copy profile link"
                      className="p-2.5 min-h-[42px] min-w-[42px] inline-flex items-center justify-center text-[#5C434B] dark:text-zinc-300 glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 rounded-xl cursor-pointer transition-colors"
                    >
                      <Share2 className="w-4 h-4" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const muted = toggleMuteUser(activeProfile.user_id);
                        showToast({
                          type: 'info',
                          title: muted ? 'Member muted' : 'Member unmuted',
                          message: muted
                            ? `${activeProfile.display_name} will be hidden from your feed & World Chat.`
                            : `${activeProfile.display_name} unmuted.`,
                        });
                      }}
                      title={isProfileMuted ? 'Unmute member' : 'Mute member'}
                      aria-label={isProfileMuted ? 'Unmute member' : 'Mute member'}
                      className={`p-2.5 min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-xl cursor-pointer transition-colors ${
                        isProfileMuted
                          ? 'bg-amber-500/15 backdrop-blur-md border border-amber-400/30 text-amber-800 dark:text-amber-300'
                          : 'glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 text-[#5C434B] dark:text-zinc-300'
                      }`}
                    >
                      <VolumeX className="w-4 h-4" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const blocked = toggleBlockUser(activeProfile.user_id);
                        showToast({
                          type: blocked ? 'warning' : 'info',
                          title: blocked ? 'Account blocked' : 'Account unblocked',
                          message: blocked
                            ? `${activeProfile.display_name} can no longer message you or appear in your feeds.`
                            : `${activeProfile.display_name} unblocked.`,
                        });
                      }}
                      title={isProfileBlocked ? 'Unblock account' : 'Block account'}
                      aria-label={isProfileBlocked ? 'Unblock account' : 'Block account'}
                      className={`p-2.5 min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-xl cursor-pointer transition-colors ${
                        isProfileBlocked
                          ? 'bg-red-500/15 backdrop-blur-md border border-red-400/30 text-red-700 dark:text-red-300'
                          : 'glass-subtle hover:bg-red-500/12 text-[#5C434B] dark:text-zinc-300 hover:text-red-600 dark:hover:text-red-300'
                      }`}
                    >
                      <Ban className="w-4 h-4" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setReportTarget({
                          targetType: 'account',
                          targetId: activeProfile.user_id,
                          targetAuthorId: activeProfile.user_id,
                          targetAuthorName: activeProfile.display_name,
                          targetExcerpt: activeProfile.bio || `@${activeProfile.username || 'member'}`,
                        })
                      }
                      title="Report account"
                      aria-label="Report account"
                      className="p-2.5 min-h-[42px] min-w-[42px] inline-flex items-center justify-center text-[#5C434B] dark:text-zinc-300 glass-subtle hover:bg-red-500/12 hover:text-red-600 dark:hover:text-red-300 rounded-xl cursor-pointer transition-colors"
                    >
                      <Flag className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </>
                )}
              </div>
            </div>

            {saveSuccess && (
              <div className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 px-3 py-1.5 rounded-lg">
                <Check className="w-4 h-4" aria-hidden="true" />
                <span>Profile updated</span>
              </div>
            )}

            {/* Facebook-Style Profile Navigation Tabs: Posts · About · Friends · Photos · Albums */}
            <nav
              ref={tabAnchorRef}
              aria-label="Profile sections"
              className="mt-4 pt-2 border-t border-black/[0.06] dark:border-white/[0.08] w-full max-w-full flex items-center gap-1 overflow-x-auto overscroll-x-contain touch-pan-x select-none no-scrollbar"
            >
              {(
                [
                  { id: 'posts', label: 'Posts', count: isProfileBlocked ? 0 : userPublicPosts.length },
                  { id: 'about', label: 'About', count: null },
                  { id: 'friends', label: 'Friends', count: mutualFriendIds.size },
                  { id: 'photos', label: 'Photos', count: isProfileBlocked ? 0 : combinedPhotos.length },
                  { id: 'albums', label: 'Albums', count: isProfileBlocked ? 0 : userAlbums.length },
                ] as const
              ).map((tab) => {
                const active = profileTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    draggable={false}
                    onClick={() => setProfileTab(tab.id)}
                    className={`relative px-3.5 sm:px-4 py-2.5 min-h-[44px] text-sm font-semibold whitespace-nowrap rounded-xl transition-colors cursor-pointer inline-flex items-center gap-1.5 shrink-0 select-none ${
                      active
                        ? 'text-[#881337] dark:text-rose-300 bg-[#881337]/10 dark:bg-rose-500/15'
                        : 'text-[#5C434B] dark:text-zinc-400 hover:bg-black/5 dark:hover:bg-white/10 hover:text-[#1C1014] dark:hover:text-white'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {tab.count !== null && (
                      <span className="text-xs font-mono opacity-75 tabular-nums">
                        ({tab.count})
                      </span>
                    )}
                    {active && (
                      <span className="absolute inset-x-3 -bottom-2 h-0.5 rounded-full bg-[#881337] dark:bg-rose-400" />
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      </section>

      {isProfileBlocked && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5">
          <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Ban className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0" aria-hidden="true" />
              <div>
                <p className="text-sm font-bold text-red-900 dark:text-red-200">
                  You blocked {activeProfile.display_name}
                </p>
                <p className="text-xs text-red-700 dark:text-red-300">
                  Their timeline posts, photos, and messages are hidden while blocked.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                toggleBlockUser(activeProfile.user_id);
                showToast({ type: 'info', title: 'Account unblocked' });
              }}
              className="px-3.5 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-red-200 dark:border-red-800 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-100/60 cursor-pointer"
            >
              Unblock Account
            </button>
          </div>
        </div>
      )}

      {/* Main Tab Body */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 pb-10">
        {isProfileBlocked ? (
          <div className="glass-surface rounded-2xl p-10 text-center text-sm sm:text-base text-[#6B5058] dark:text-zinc-400">
            Posts, photos, and interactions from blocked accounts are hidden.
          </div>
        ) : profileTab === 'posts' ? (
          /* ======================== 1. POSTS TAB (Facebook 2-Column Layout) ======================== */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Sidebar: Intro · Photos Preview · Friends Preview */}
            <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-5">
              <div className="glass-surface rounded-2xl p-4 sm:p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-bold text-[#1C1014] dark:text-zinc-100">Intro</h2>
                  {isOwnProfile && !isEditing && (
                    <button
                      type="button"
                      onClick={() => setIsEditing(true)}
                      className="text-xs font-semibold text-[#881337] dark:text-rose-300 hover:underline cursor-pointer"
                    >
                      Edit
                    </button>
                  )}
                </div>

                {!isEditing ? (
                  <div className="space-y-2.5">
                    <p className="text-[15px] text-[#2D141B] dark:text-zinc-200 leading-relaxed">
                      {activeProfile.bio.trim() ? (
                        <RichTextWithMentions
                          text={activeProfile.bio.trim()}
                          membersMap={membersMap}
                          onOpenProfile={onSelectUser}
                        />
                      ) : isOwnProfile ? (
                        'Add a short bio, campus or organization, and @username so ONEWALL members can connect with you.'
                      ) : (
                        'This member has not added a bio yet.'
                      )}
                    </p>

                    <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.08] space-y-2 text-[14px] text-[#5C434B] dark:text-zinc-400">
                      {activeProfile.username && (
                        <p className="font-mono text-[14px] text-[#4C0519] dark:text-rose-300">
                          @{activeProfile.username}
                        </p>
                      )}
                      {activeProfile.location && (
                        <p className="inline-flex items-center gap-1.5">
                          <MapPin className="w-4 h-4 text-[#881337] dark:text-rose-400 shrink-0" aria-hidden="true" />
                          <span>{activeProfile.location}</span>
                        </p>
                      )}
                    </div>
                  </div>
                ) : (
                  renderEditProfileForm()
                )}
              </div>

              {/* Photos Preview Card */}
              <div className="glass-surface rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-bold text-[#1C1014] dark:text-zinc-100">Photos</h2>
                  <button
                    type="button"
                    onClick={() => setProfileTab('photos')}
                    className="text-xs font-semibold text-[#881337] dark:text-rose-300 hover:underline cursor-pointer"
                  >
                    See all photos
                  </button>
                </div>

                {combinedPhotos.length === 0 ? (
                  <p className="text-xs text-[#6B5058] dark:text-zinc-400 py-3">
                    No photos shared yet.
                  </p>
                ) : (
                  <div className="grid grid-cols-3 gap-1.5 rounded-xl overflow-hidden">
                    {combinedPhotos.slice(0, 9).map((photo, idx) => (
                      <button
                        key={`preview-${photo.id}`}
                        type="button"
                        onClick={() => setViewerState({ photos: combinedPhotos, index: idx })}
                        className="aspect-square overflow-hidden bg-black/5 cursor-zoom-in"
                      >
                        <img
                          src={photo.thumbnail_url || photo.image_url}
                          alt={photo.caption || 'Photo'}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          className="w-full h-full object-cover hover:scale-105 transition-transform"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Friends Preview Card */}
              <div className="glass-surface rounded-2xl p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-bold text-[#1C1014] dark:text-zinc-100">Friends</h2>
                    <p className="text-xs text-[#6B5058] dark:text-zinc-400 tabular-nums">
                      {mutualFriendIds.size} mutual friend{mutualFriendIds.size === 1 ? '' : 's'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDirectoryTab('friends');
                      setProfileTab('friends');
                    }}
                    className="text-xs font-semibold text-[#881337] dark:text-rose-300 hover:underline cursor-pointer"
                  >
                    See all friends
                  </button>
                </div>

                {friendsMembers.length === 0 ? (
                  <p className="text-xs text-[#6B5058] dark:text-zinc-400 py-2">
                    No mutual friends yet.
                  </p>
                ) : (
                  <div className="grid grid-cols-3 gap-2.5">
                    {friendsMembers.slice(0, 6).map((friend) => (
                      <button
                        key={`fp-${friend.user_id}`}
                        type="button"
                        onClick={() => onSelectUser(friend.user_id)}
                        className="text-left group cursor-pointer space-y-1"
                      >
                        <div className="aspect-square rounded-xl overflow-hidden bg-gradient-to-br from-[#580B1F] to-[#9F1239] border border-black/8 dark:border-white/10">
                          <UserAvatar
                            src={friend.avatar_url}
                            name={friend.display_name}
                            roundedClassName="rounded-none"
                            className="w-full h-full group-hover:scale-105 transition-transform"
                            initialsClassName="text-lg font-serif font-bold"
                          />
                        </div>
                        <p className="text-xs font-semibold truncate text-[#1C1014] dark:text-zinc-200 group-hover:text-[#881337] dark:group-hover:text-rose-300">
                          {friend.display_name}
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: Timeline (List / Instagram 3-Column Grid) & Profile Wall */}
            <div className="lg:col-span-7 space-y-4">
              <div className="glass-surface rounded-2xl p-3 sm:p-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPostsSubTab('timeline')}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors tabular-nums ${
                      postsSubTab === 'timeline'
                        ? 'bg-[#881337] text-white shadow-xs'
                        : 'glass-subtle text-[#5C434B] dark:text-zinc-300'
                    }`}
                  >
                    Timeline ({userPublicPosts.length})
                  </button>
                  {canUseWallAndQa && (
                    <button
                      type="button"
                      onClick={() => setPostsSubTab('wall')}
                      className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors tabular-nums ${
                        postsSubTab === 'wall'
                          ? 'bg-[#881337] text-white shadow-xs'
                          : 'glass-subtle text-[#5C434B] dark:text-zinc-300'
                      }`}
                    >
                      Profile Wall ({wallPosts.length})
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  {postsSubTab === 'timeline' && userPublicPosts.length > 0 && (
                    <div
                      className="inline-flex items-center gap-0.5 p-0.5 rounded-xl glass-subtle"
                      role="group"
                      aria-label="Timeline layout"
                    >
                      <button
                        type="button"
                        onClick={() => setTimelineLayout('list')}
                        title="Timeline Feed View"
                        aria-label="Timeline feed view"
                        aria-pressed={timelineLayout === 'list'}
                        className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                          timelineLayout === 'list'
                            ? 'bg-white dark:bg-zinc-800 text-[#881337] dark:text-rose-300 shadow-xs'
                            : 'text-[#5C434B] dark:text-zinc-400 hover:text-[#1C1014] dark:hover:text-white'
                        }`}
                      >
                        <List className="w-4 h-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setTimelineLayout('grid')}
                        title="Instagram Grid View"
                        aria-label="Instagram grid view"
                        aria-pressed={timelineLayout === 'grid'}
                        className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                          timelineLayout === 'grid'
                            ? 'bg-white dark:bg-zinc-800 text-[#881337] dark:text-rose-300 shadow-xs'
                            : 'text-[#5C434B] dark:text-zinc-400 hover:text-[#1C1014] dark:hover:text-white'
                        }`}
                      >
                        <LayoutGrid className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                  <span className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-amber-700 dark:text-amber-300 tabular-nums shrink-0">
                    <Flame className="w-4 h-4 text-amber-500" aria-hidden="true" />
                    {streakDays}d streak
                  </span>
                </div>
              </div>

              {(postsSubTab === 'timeline' || !canUseWallAndQa) && onThisDayMemories.length > 0 && (
                <div className="glass-surface rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#881337] dark:text-rose-300">
                    <History className="w-4 h-4" aria-hidden="true" />
                    <span>On This Day Memory</span>
                  </div>
                  {onThisDayMemories.map((mem) => (
                    <div
                      key={`mem-${mem.id}`}
                      className="p-3 rounded-xl glass-subtle flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-[11px] font-mono text-[#6B5058] dark:text-zinc-400">
                          {formatDate(mem.created_at)}
                        </p>
                        <p className="text-sm text-[#1C1014] dark:text-zinc-200 truncate">
                          {mem.caption || 'Shared media post'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenFeedPost(mem.id)}
                        className="min-h-[34px] px-3 rounded-lg bg-[#881337] text-white text-xs font-semibold shrink-0 cursor-pointer"
                      >
                        Revisit
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {canUseWallAndQa && postsSubTab === 'wall' ? (
                <div className="space-y-4">
                  {canWriteOnWall ? (
                    <form
                      onSubmit={handleSubmitWallPost}
                      className="glass-surface rounded-2xl p-4 space-y-3"
                    >
                      <p className="text-xs font-semibold text-[#5C434B] dark:text-zinc-300">
                        {isOwnProfile
                          ? 'Write a note on your Profile Wall'
                          : `Write something on ${activeProfile.display_name}'s Wall (Mutual Friends)`}
                      </p>
                      <textarea
                        value={wallDraft}
                        onChange={(e) => setWallDraft(e.target.value)}
                        rows={3}
                        placeholder={
                          isOwnProfile
                            ? 'Pin a greeting or wall note for friends...'
                            : `Say hello to ${activeProfile.display_name}...`
                        }
                        className="w-full rounded-xl glass-input px-3.5 py-2.5 text-sm text-[#1C1014] dark:text-zinc-100 focus:outline-none focus:border-[#881337] dark:focus:border-rose-400"
                      />
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={!wallDraft.trim() || isPostingWall}
                          className="min-h-[40px] px-4 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          {isPostingWall ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Send className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>Post to Wall</span>
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="glass-surface rounded-2xl p-4 flex items-center gap-2.5 text-xs text-[#5C434B] dark:text-zinc-300">
                      <Lock className="w-4 h-4 text-[#881337] dark:text-rose-400 shrink-0" aria-hidden="true" />
                      <span>
                        Follow {activeProfile.display_name} and become mutual friends to write on their Profile Wall.
                      </span>
                    </div>
                  )}

                  {isLoadingWall ? (
                    <div className="glass-surface rounded-2xl p-8 text-center text-sm text-[#6B5058]">
                      Loading Profile Wall...
                    </div>
                  ) : wallPosts.length === 0 ? (
                    <div className="glass-surface rounded-2xl p-10 text-center text-sm text-[#6B5058] dark:text-zinc-400">
                      No wall posts yet.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {wallPosts.map((wp) => {
                        const wpName =
                          wp.author_id === user.id
                            ? displayName
                            : membersMap[wp.author_id]?.display_name?.trim() ||
                              wp.author_name ||
                              'Member';
                        const wpAvatar =
                          wp.author_id === user.id
                            ? avatarUrl || ''
                            : membersMap[wp.author_id]?.avatar_url || wp.author_avatar || '';
                        return (
                          <article key={wp.id} className="glass-surface rounded-2xl p-4 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => onSelectUser(wp.author_id)}
                                className="flex items-center gap-2.5 text-left cursor-pointer"
                              >
                                <UserAvatar
                                  src={wpAvatar}
                                  name={wpName}
                                  className="w-8 h-8 border border-[#DEC7CE] dark:border-zinc-700 shrink-0"
                                  initialsClassName="text-xs font-bold"
                                />
                                <div>
                                  <p className="text-sm font-semibold">{wpName}</p>
                                  <p className="text-xs font-mono text-[#6B5058] dark:text-zinc-400">
                                    {formatDate(wp.created_at)}
                                  </p>
                                </div>
                              </button>
                            {(wp.author_id === user.id ||
                              wp.target_user_id === user.id ||
                              isOwner) && (
                              <button
                                type="button"
                                onClick={() =>
                                  void deleteProfileWallPost(wp.id).then(() =>
                                    setWallPosts((prev) => prev.filter((item) => item.id !== wp.id)),
                                  )
                                }
                                aria-label="Delete wall post"
                                className="p-1.5 text-[#8E737B] hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                          <p className="text-sm leading-relaxed whitespace-pre-wrap">{wp.body}</p>
                        </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : userPublicPosts.length === 0 ? (
                <div className="glass-surface rounded-2xl p-10 text-center text-sm sm:text-base text-[#6B5058] dark:text-zinc-400">
                  No public feed posts yet.
                </div>
              ) : timelineLayout === 'grid' ? (
                <div className="grid grid-cols-3 gap-1 sm:gap-1.5 rounded-2xl overflow-hidden">
                  {userPublicPosts.map((post) => {
                    const firstImage = post.media.find((m) => m.type === 'image');
                    const firstVideo = post.media.find((m) => m.type === 'video');
                    const hasMultiple = post.media.length > 1;
                    return (
                      <button
                        key={`ig-grid-${post.id}`}
                        type="button"
                        onClick={() => onOpenFeedPost(post.id)}
                        className="group relative aspect-square overflow-hidden bg-black/[0.04] dark:bg-white/[0.05] cursor-pointer text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#881337]"
                      >
                        {firstImage ? (
                          <img
                            src={firstImage.url}
                            alt={post.caption || 'Post media'}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : firstVideo ? (
                          <video
                            src={firstVideo.url}
                            muted
                            playsInline
                            preload="metadata"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full p-2.5 sm:p-3.5 bg-gradient-to-br from-[#580B1F]/90 via-[#881337]/85 to-[#4C0519]/90 text-white flex flex-col justify-between">
                            <span className="text-[10px] font-mono opacity-80">
                              {formatDate(post.created_at)}
                            </span>
                            <p className="text-[11px] sm:text-xs font-medium leading-snug line-clamp-4">
                              {post.caption || 'ONEWALL post'}
                            </p>
                          </div>
                        )}

                        {firstVideo && (
                          <span className="absolute top-2 right-2 w-6 h-6 rounded-full glass-icon-overlay flex items-center justify-center">
                            <Video className="w-3 h-3" aria-hidden="true" />
                          </span>
                        )}
                        {!firstVideo && hasMultiple && (
                          <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md glass-icon-overlay text-[10px] font-bold tabular-nums">
                            {post.media.length}
                          </span>
                        )}

                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-semibold px-2 text-center">
                          <span className="line-clamp-2">
                            {post.caption ? post.caption : 'View post'}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-4">
                  {userPublicPosts.map((post) => {
                    const postIsOwner = Boolean(post.author_is_owner) || resolvedOwner;
                    const images = post.media.filter((m) => m.type === 'image');
                    const videos = post.media.filter((m) => m.type === 'video');
                    const docs = post.media.filter((m) => m.type === 'document');

                    return (
                      <article
                        key={post.id}
                        className={`rounded-2xl p-4 sm:p-5 transition-colors ${
                          postIsOwner
                            ? 'glass-surface border-amber-400/80 dark:border-amber-600/50 bg-gradient-to-br from-amber-50/55 via-white/80 to-amber-50/20 dark:from-amber-950/25 dark:via-zinc-900/75 dark:to-amber-950/15 ring-1 ring-amber-400/20'
                            : 'glass-surface'
                        }`}
                      >
                        {postIsOwner && (
                          <div className="mb-3 px-3 py-1.5 rounded-xl bg-amber-100/90 border border-amber-300 text-amber-900 text-xs font-bold flex items-center gap-1.5">
                            <Crown className="w-3.5 h-3.5 text-amber-700 shrink-0" aria-hidden="true" />
                            <span>Official Announcement</span>
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <UserAvatar
                              src={resolvedAvatarUrl}
                              name={activeProfile.display_name}
                              className="w-9 h-9 border border-[#DEC7CE] dark:border-zinc-700 shrink-0"
                              initialsClassName="text-xs font-semibold"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-[15px] font-semibold text-[#1C1014] dark:text-zinc-100 break-words leading-snug">
                                  {activeProfile.display_name}
                                </span>
                                <UserBadges
                                  isOwner={postIsOwner}
                                  isDeveloper={resolvedDeveloper}
                                  isVerified={resolvedVerified}
                                  compact
                                />
                              </div>
                              <p className="text-[13px] font-mono text-[#6B5058] dark:text-zinc-400">
                                {formatDate(post.created_at)}
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => onOpenFeedPost(post.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[13px] font-semibold text-[#4C0519] dark:text-rose-300 glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 rounded-lg transition-colors shrink-0 cursor-pointer"
                          >
                            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>View in Feed</span>
                          </button>
                        </div>

                        {post.caption && (
                          <ExpandableText
                            text={post.caption}
                            maxChars={320}
                            maxLines={6}
                            membersMap={membersMap}
                            onOpenProfile={onSelectUser}
                            className="mt-3 text-[15px] text-[#1C1014] dark:text-zinc-100 leading-relaxed"
                          />
                        )}

                        {images.length > 0 && (
                          <div
                            className={`mt-3 grid gap-2 ${
                              images.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
                            }`}
                          >
                            {images.slice(0, 4).map((img, idx) => {
                              const imgKey = `${post.id}-tl-${idx}`;
                              const isSingle = images.length === 1;
                              const orientation = timelineOrientations[imgKey];
                              return (
                                <button
                                  key={imgKey}
                                  type="button"
                                  onClick={() =>
                                    openSingleImageInViewer(
                                      img.url,
                                      post.caption || `${activeProfile.display_name}'s photo`,
                                      post.id,
                                    )
                                  }
                                  className={`relative overflow-hidden rounded-xl border border-black/10 dark:border-white/10 cursor-zoom-in ${
                                    isSingle
                                      ? orientation === 'portrait'
                                        ? 'w-full flex justify-center bg-black/[0.03] dark:bg-white/[0.03]'
                                        : 'w-full bg-zinc-950/5'
                                      : 'aspect-[4/3] bg-black/[0.04] dark:bg-white/[0.04]'
                                  }`}
                                >
                                  <img
                                    src={img.url}
                                    alt={post.caption || 'Timeline photo'}
                                    referrerPolicy="no-referrer"
                                    loading="lazy"
                                    onLoad={(e) => {
                                      const el = e.currentTarget;
                                      const nextOri: 'portrait' | 'landscape' =
                                        el.naturalHeight > el.naturalWidth ? 'portrait' : 'landscape';
                                      setTimelineOrientations((prev) =>
                                        prev[imgKey] === nextOri ? prev : { ...prev, [imgKey]: nextOri },
                                      );
                                    }}
                                    className={
                                      isSingle
                                        ? orientation === 'portrait'
                                          ? 'max-h-[560px] w-auto max-w-full object-contain mx-auto'
                                          : 'w-full h-auto max-h-[520px] object-contain mx-auto'
                                        : 'w-full h-full object-cover'
                                    }
                                  />
                                  {idx === 3 && images.length > 4 && (
                                    <span className="absolute inset-0 bg-black/55 text-white font-bold text-lg flex items-center justify-center">
                                      +{images.length - 4}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {videos.length > 0 && (
                          <div className="mt-3 space-y-2">
                            {videos.map((vid, idx) => (
                              <div
                                key={`${post.id}-tl-vid-${idx}`}
                                className="rounded-xl overflow-hidden border border-black/10 dark:border-white/10 bg-zinc-950"
                              >
                                <video
                                  src={vid.url}
                                  controls
                                  playsInline
                                  preload="metadata"
                                  onPlay={(e) => {
                                    const el = e.currentTarget;
                                    el.muted = false;
                                    el.volume = 1;
                                  }}
                                  className="w-full max-h-[460px] bg-zinc-950"
                                />
                              </div>
                            ))}
                          </div>
                        )}

                        {docs.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-2">
                            {docs.map((doc, idx) => (
                              <a
                                key={`${post.id}-tl-doc-${idx}`}
                                href={doc.url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg glass-subtle text-xs font-medium text-[#4C0519] dark:text-rose-200 hover:bg-white/80 dark:hover:bg-zinc-800/80"
                              >
                                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                                <span className="truncate max-w-[200px]">{doc.name || 'Attachment'}</span>
                              </a>
                            ))}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : profileTab === 'about' ? (
          /* ======================== 2. ABOUT TAB (Overview · Badges · Ask Me Anything) ======================== */
          <div className="space-y-4">
            <div className="glass-surface rounded-2xl p-3 flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'overview', label: 'Overview & Bio', icon: Globe2 },
                  {
                    id: 'badges',
                    label: `Milestone Badges (${unlockedBadgesCount}/${achievementBadges.length})`,
                    icon: Award,
                  },
                  ...(canUseWallAndQa
                    ? ([{ id: 'ama', label: 'Ask Me Anything (AMA)', icon: HelpCircle }] as const)
                    : []),
                ] as const
              ).map((sub) => {
                const Icon = sub.icon;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setAboutSubTab(sub.id)}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      aboutSubTab === sub.id
                        ? 'bg-[#881337] text-white'
                        : 'glass-subtle text-[#5C434B] dark:text-zinc-300'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{sub.label}</span>
                  </button>
                );
              })}
            </div>

            {aboutSubTab === 'overview' || (aboutSubTab === 'ama' && !canUseWallAndQa) ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 glass-surface rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg font-bold">Profile Details</h2>
                    {isOwnProfile && canEditProfile && !isEditing && (
                      <button
                        type="button"
                        onClick={() => setIsEditing(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl glass-subtle text-xs font-semibold text-[#881337] dark:text-rose-300 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Edit Details</span>
                      </button>
                    )}
                  </div>

                  {isEditing ? (
                    renderEditProfileForm()
                  ) : (
                    <div className="space-y-3 text-sm">
                      <div>
                        <p className="text-xs font-mono uppercase tracking-wide text-[#6B5058] dark:text-zinc-400">
                          Bio
                        </p>
                        <p className="mt-1 leading-relaxed text-[#2D141B] dark:text-zinc-200">
                          {activeProfile.bio.trim() ? (
                            <RichTextWithMentions
                              text={activeProfile.bio.trim()}
                              membersMap={membersMap}
                              onOpenProfile={onSelectUser}
                            />
                          ) : (
                            'No bio provided yet.'
                          )}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-black/[0.06] dark:border-white/[0.08]">
                        <div>
                          <p className="text-xs font-mono uppercase tracking-wide text-[#6B5058] dark:text-zinc-400">
                            Username
                          </p>
                          <p className="mt-0.5 font-mono font-semibold text-[#4C0519] dark:text-rose-300">
                            {activeProfile.username ? `@${activeProfile.username}` : 'Not set'}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs font-mono uppercase tracking-wide text-[#6B5058] dark:text-zinc-400">
                            Campus / Location
                          </p>
                          <p className="mt-0.5 font-semibold">
                            {activeProfile.location || 'Not set'}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="lg:col-span-5 glass-surface rounded-2xl p-5 space-y-3">
                  <h3 className="text-base font-bold">Community Summary</h3>
                  <div className="grid grid-cols-2 gap-2.5 text-sm">
                    <div className="p-3 rounded-xl glass-subtle">
                      <p className="text-xs text-[#6B5058] dark:text-zinc-400">Posts</p>
                      <p className="text-lg font-bold tabular-nums">{userPublicPosts.length}</p>
                    </div>
                    <div className="p-3 rounded-xl glass-subtle">
                      <p className="text-xs text-[#6B5058] dark:text-zinc-400">Photos</p>
                      <p className="text-lg font-bold tabular-nums">{combinedPhotos.length}</p>
                    </div>
                    <div className="p-3 rounded-xl glass-subtle">
                      <p className="text-xs text-[#6B5058] dark:text-zinc-400">Albums</p>
                      <p className="text-lg font-bold tabular-nums">{userAlbums.length}</p>
                    </div>
                    <div className="p-3 rounded-xl glass-subtle">
                      <p className="text-xs text-[#6B5058] dark:text-zinc-400">Milestones</p>
                      <p className="text-lg font-bold tabular-nums">
                        {unlockedBadgesCount}/{achievementBadges.length}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            ) : aboutSubTab === 'badges' ? (
              /* Badges Showcase */
              <div className="space-y-4">
                <div className="glass-surface rounded-2xl p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5">
                      <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500 to-[#881337] text-white flex items-center justify-center shrink-0 shadow-sm">
                        <OnewallMilestoneCrest className="w-6 h-6" />
                      </div>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-serif text-lg font-bold">
                            Lv. {milestoneSummary.level} · {milestoneSummary.rankTitle}
                          </h3>
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-500/12 border border-emerald-500/25 text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            <span>Real-Time Sync</span>
                          </span>
                        </div>
                        <p className="text-xs text-[#5C434B] dark:text-zinc-400 mt-0.5 tabular-nums">
                          Unlocked {unlockedBadgesCount} of {achievementBadges.length} milestones ·{' '}
                          <span className="font-semibold text-[#881337] dark:text-rose-300">
                            {milestoneSummary.totalXp.toLocaleString()} XP
                          </span>{' '}
                          · {streakDays}-Day Activity Streak
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl glass-subtle text-xs font-mono font-semibold text-amber-700 dark:text-amber-300 tabular-nums shrink-0">
                      <Flame className="w-4 h-4 text-amber-500" aria-hidden="true" />
                      <span>{streakDays}d streak</span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-mono text-[#6B5058] dark:text-zinc-400 tabular-nums">
                      <span>Level {milestoneSummary.level} Progress</span>
                      <span>
                        {milestoneSummary.currentLevelXp}/{milestoneSummary.nextLevelXp} XP to Lv.{' '}
                        {milestoneSummary.level + 1}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#881337] via-rose-500 to-amber-500 transition-all duration-500"
                        style={{ width: `${milestoneSummary.progressPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                {closestMilestones.length > 0 && (
                  <div className="glass-surface rounded-2xl p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#881337] dark:text-rose-300">
                        <MilestoneTargetGlyph className="w-3.5 h-3.5" />
                        <span>Next Closest Milestones</span>
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {closestMilestones.map((badge) => {
                        const pct = Math.min(
                          100,
                          Math.round(
                            (badge.progressCurrent / Math.max(1, badge.progressTarget)) * 100,
                          ),
                        );
                        return (
                          <div
                            key={`next-${badge.id}`}
                            className="p-3 rounded-xl glass-subtle space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p className="text-xs font-bold truncate">{badge.title}</p>
                              <span className="text-[10px] font-mono font-semibold text-[#881337] dark:text-rose-300 shrink-0">
                                +{badge.xp} XP
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[#881337]"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <p className="text-[11px] font-mono text-[#6B5058] dark:text-zinc-400 tabular-nums">
                              {badge.progressCurrent}/{badge.progressTarget} {badge.unitLabel} ({pct}%)
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="glass-surface rounded-2xl p-3 space-y-2.5">
                  <div className="flex items-center gap-1.5">
                    {(
                      [
                        { id: 'all', label: `All (${achievementBadges.length})` },
                        { id: 'unlocked', label: `Unlocked (${unlockedBadgesCount})` },
                        {
                          id: 'in-progress',
                          label: `In Progress (${achievementBadges.length - unlockedBadgesCount})`,
                        },
                      ] as const
                    ).map((statusTab) => (
                      <button
                        key={statusTab.id}
                        type="button"
                        onClick={() => setBadgeStatusFilter(statusTab.id)}
                        className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer tabular-nums ${
                          badgeStatusFilter === statusTab.id
                            ? 'bg-[#881337] text-white'
                            : 'glass-subtle text-[#5C434B] dark:text-zinc-300'
                        }`}
                      >
                        {statusTab.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                    {(
                      ['all', 'Community', 'Social', 'Study', 'Market', 'Streak'] as const
                    ).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setBadgeCategoryFilter(cat)}
                        className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                          badgeCategoryFilter === cat
                            ? 'bg-black/85 text-white dark:bg-white dark:text-zinc-950'
                            : 'glass-subtle text-[#5C434B] dark:text-zinc-300'
                        }`}
                      >
                        {cat === 'all' ? 'All Categories' : cat}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {filteredBadges.map((badge: AchievementBadgeItem) => {
                    const pct = Math.min(
                      100,
                      Math.round((badge.progressCurrent / Math.max(1, badge.progressTarget)) * 100),
                    );
                    const tierStyles: Record<
                      AchievementBadgeTier,
                      { chip: string; icon: string; ring: string; label: string }
                    > = {
                      bronze: {
                        chip: 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/25',
                        icon: 'bg-gradient-to-br from-amber-600 to-orange-700 text-white',
                        ring: 'border-amber-500/35 dark:border-amber-400/30',
                        label: 'Bronze',
                      },
                      silver: {
                        chip: 'bg-slate-500/12 text-slate-700 dark:text-slate-200 border-slate-400/30',
                        icon: 'bg-gradient-to-br from-slate-500 to-zinc-700 text-white',
                        ring: 'border-slate-400/45 dark:border-slate-300/30',
                        label: 'Silver',
                      },
                      gold: {
                        chip: 'bg-yellow-500/15 text-amber-800 dark:text-yellow-300 border-yellow-500/35',
                        icon: 'bg-gradient-to-br from-yellow-500 to-amber-600 text-white',
                        ring: 'border-yellow-500/45 dark:border-yellow-400/40',
                        label: 'Gold',
                      },
                      platinum: {
                        chip: 'bg-fuchsia-500/14 text-fuchsia-800 dark:text-fuchsia-300 border-fuchsia-500/30',
                        icon: 'bg-gradient-to-br from-indigo-600 via-[#881337] to-fuchsia-600 text-white',
                        ring: 'border-fuchsia-500/45 dark:border-fuchsia-400/40',
                        label: 'Platinum',
                      },
                    };
                    const tStyle = tierStyles[badge.tier];

                    return (
                      <div
                        key={badge.id}
                        className={`p-4 rounded-xl border space-y-2.5 ${
                          badge.unlocked ? `glass-surface ${tStyle.ring}` : 'glass-subtle opacity-85'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                                badge.unlocked
                                  ? tStyle.icon
                                  : 'glass-subtle text-[#8E737B] dark:text-zinc-400'
                              }`}
                            >
                              <MilestoneOriginalBadgeIcon iconKey={badge.iconKey} className="w-4 h-4" />
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-bold truncate">{badge.title}</p>
                              <p className="text-[11px] font-mono uppercase text-[#6B5058] dark:text-zinc-400">
                                {badge.category} · {badge.unlocked ? 'Unlocked' : 'In Progress'}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-semibold ${tStyle.chip}`}
                          >
                            {tStyle.label}
                          </span>
                        </div>
                        <p className="text-xs text-[#5C434B] dark:text-zinc-400 leading-relaxed">
                          {badge.description}
                        </p>
                        <div className="space-y-1">
                          <div className="h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${badge.unlocked ? 'bg-emerald-600' : 'bg-[#881337]'}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <div className="flex items-center justify-between text-[11px] font-mono text-[#6B5058] dark:text-zinc-400 tabular-nums">
                            <span>{pct}%</span>
                            <span>
                              {badge.progressCurrent}/{badge.progressTarget} {badge.unitLabel}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              /* Anonymous Q&A (AMA) */
              <div className="space-y-4">
                {isOwnProfile && (
                  <div className="glass-surface rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <h3 className="font-serif text-base font-bold">
                          Anonymous Q&amp;A Inbox Settings
                        </h3>
                        <p className="text-xs text-[#5C434B] dark:text-zinc-400">
                          Allow members to send anonymous questions you can answer on your Profile, Feed, or 24h Story.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={isSavingQa}
                        onClick={() => void handleToggleAmaSetting(!qaSettings.ama_enabled)}
                        className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer ${
                          qaSettings.ama_enabled
                            ? 'bg-emerald-600 text-white'
                            : 'glass-subtle text-[#5C434B] dark:text-zinc-300'
                        }`}
                      >
                        {qaSettings.ama_enabled ? 'AMA Active' : 'AMA Paused'}
                      </button>
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={qaPromptDraft}
                        onChange={(e) => setQaPromptDraft(e.target.value)}
                        placeholder="Custom AMA prompt..."
                        className="flex-1 min-h-[38px] px-3 rounded-xl glass-input text-xs text-[#1C1014] dark:text-zinc-100 focus:outline-none focus:border-[#881337]"
                      />
                      <button
                        type="button"
                        disabled={isSavingQa}
                        onClick={() =>
                          void handleToggleAmaSetting(qaSettings.ama_enabled, qaPromptDraft)
                        }
                        className="min-h-[38px] px-3.5 rounded-xl bg-[#881337] text-white text-xs font-semibold cursor-pointer"
                      >
                        Save Prompt
                      </button>
                    </div>
                  </div>
                )}

                {qaSettings.ama_enabled ? (
                  <form
                    onSubmit={handleSendAmaQuestion}
                    className="glass-surface rounded-2xl p-4 space-y-3"
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#881337] dark:text-rose-300">
                      <HelpCircle className="w-4 h-4" aria-hidden="true" />
                      <span>{qaSettings.ama_prompt || 'Ask me anything anonymously!'}</span>
                    </div>
                    <textarea
                      value={amaAskDraft}
                      onChange={(e) => setAmaAskDraft(e.target.value)}
                      rows={2}
                      placeholder={`Send an anonymous question to ${activeProfile.display_name}...`}
                      className="w-full rounded-xl glass-input px-3.5 py-2.5 text-sm text-[#1C1014] dark:text-zinc-100 focus:outline-none focus:border-[#881337]"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[#6B5058] dark:text-zinc-400">
                        Your identity stays completely anonymous.
                      </span>
                      <button
                        type="submit"
                        disabled={!amaAskDraft.trim() || isSendingAma}
                        className="min-h-[38px] px-4 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {isSendingAma ? 'Sending...' : 'Send Anonymously'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="glass-surface rounded-2xl p-6 text-center text-xs text-[#6B5058] dark:text-zinc-400">
                    {activeProfile.display_name} currently has Anonymous Q&amp;A paused.
                  </div>
                )}

                {isLoadingQa ? (
                  <div className="glass-surface rounded-2xl p-8 text-center text-sm text-[#6B5058]">
                    Loading Q&amp;A inbox...
                  </div>
                ) : qaQuestions.length === 0 ? (
                  <div className="glass-surface rounded-2xl p-10 text-center text-sm text-[#6B5058] dark:text-zinc-400">
                    {isOwnProfile
                      ? 'No anonymous questions in your inbox yet.'
                      : 'No answered Q&A posts yet.'}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {qaQuestions.map((q) => {
                      const draft = answerDraftById[q.id] ?? q.answer_text ?? '';
                      const isAnswering = answeringQuestionId === q.id;
                      return (
                        <div key={q.id} className="glass-surface rounded-2xl p-4 space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="space-y-1">
                              <p className="text-[11px] font-mono uppercase text-[#881337] dark:text-rose-300 font-semibold">
                                Anonymous Question · {formatDate(q.created_at)}
                              </p>
                              <p className="text-sm font-semibold">"{q.question_text}"</p>
                            </div>
                            {isOwnProfile && (
                              <button
                                type="button"
                                onClick={() =>
                                  void deleteQaQuestion(q.id).then(() =>
                                    setQaQuestions((prev) => prev.filter((item) => item.id !== q.id)),
                                  )
                                }
                                aria-label="Delete question"
                                className="p-1.5 text-[#8E737B] hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" aria-hidden="true" />
                              </button>
                            )}
                          </div>

                          {q.answer_text && !isOwnProfile && (
                            <div className="p-3 rounded-xl glass-subtle text-sm leading-relaxed">
                              <span className="font-semibold text-[#881337] dark:text-rose-300">
                                Answer:{' '}
                              </span>
                              {q.answer_text}
                            </div>
                          )}

                          {isOwnProfile && (
                            <div className="space-y-2 pt-1 border-t border-black/[0.06] dark:border-white/[0.08]">
                              <textarea
                                value={draft}
                                onChange={(e) =>
                                  setAnswerDraftById((prev) => ({
                                    ...prev,
                                    [q.id]: e.target.value,
                                  }))
                                }
                                rows={2}
                                placeholder="Write your reply..."
                                className="w-full rounded-xl glass-input px-3 py-2 text-sm text-[#1C1014] dark:text-zinc-100 focus:outline-none focus:border-[#881337]"
                              />
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={!draft.trim() || isAnswering}
                                  onClick={() => void handleAnswerAma(q, 'profile')}
                                  className="min-h-[36px] px-3 rounded-xl glass-subtle text-xs font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  Save on Profile
                                </button>
                                <button
                                  type="button"
                                  disabled={!draft.trim() || isAnswering}
                                  onClick={() => void handleAnswerAma(q, 'feed')}
                                  className="min-h-[36px] px-3 rounded-xl bg-[#881337] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Post to Feed</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={!draft.trim() || isAnswering}
                                  onClick={() => void handleAnswerAma(q, 'story')}
                                  className="min-h-[36px] px-3 rounded-xl bg-[#4C0519] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  Share to Story
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : profileTab === 'friends' ? (
          /* ======================== 3. FRIENDS TAB ======================== */
          <div className="glass-surface rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                <h2 className="text-lg font-bold">
                  {directoryTab === 'friends'
                    ? 'Mutual Friends'
                    : directoryTab === 'followers'
                      ? 'Followers'
                      : 'Following'}
                </h2>
                <span className="text-xs font-mono text-[#6B5058] dark:text-zinc-400 tabular-nums">
                  ({directoryMembers.length})
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1 p-1 glass-subtle rounded-xl">
                <button
                  type="button"
                  onClick={() => setDirectoryTab('friends')}
                  className={`py-1.5 px-3 text-xs font-semibold rounded-lg cursor-pointer tabular-nums ${
                    directoryTab === 'friends'
                      ? 'bg-white/95 dark:bg-zinc-900/95 text-[#881337] dark:text-rose-300 shadow-xs'
                      : 'text-[#5C434B] dark:text-zinc-400'
                  }`}
                >
                  Friends ({mutualFriendIds.size})
                </button>
                <button
                  type="button"
                  onClick={() => setDirectoryTab('followers')}
                  className={`py-1.5 px-3 text-xs font-semibold rounded-lg cursor-pointer tabular-nums ${
                    directoryTab === 'followers'
                      ? 'bg-white/95 dark:bg-zinc-900/95 text-[#881337] dark:text-rose-300 shadow-xs'
                      : 'text-[#5C434B] dark:text-zinc-400'
                  }`}
                >
                  Followers ({followerIds.size})
                </button>
                <button
                  type="button"
                  onClick={() => setDirectoryTab('following')}
                  className={`py-1.5 px-3 text-xs font-semibold rounded-lg cursor-pointer tabular-nums ${
                    directoryTab === 'following'
                      ? 'bg-white/95 dark:bg-zinc-900/95 text-[#881337] dark:text-rose-300 shadow-xs'
                      : 'text-[#5C434B] dark:text-zinc-400'
                  }`}
                >
                  Following ({followingIds.size})
                </button>
              </div>
            </div>

            <div className="relative max-w-md">
              <Search
                className="w-4 h-4 text-[#8E737B] dark:text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder={`Search ${directoryTab}...`}
                className="w-full pl-10 pr-3.5 py-2 min-h-[40px] text-sm glass-input focus:border-[#881337] focus:outline-none rounded-full"
              />
            </div>

            {directoryMembers.length === 0 ? (
              <p className="text-sm text-[#6B5058] dark:text-zinc-400 text-center py-8">
                {memberSearch.trim()
                  ? `No matching ${directoryTab} found.`
                  : directoryTab === 'friends'
                    ? 'No mutual friends yet. Follow members who follow you back to become mutual friends.'
                    : `No ${directoryTab} to display yet.`}
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {directoryMembers.map((member) => {
                  const isMe = member.user_id === user.id;
                  const iFollow = myFollowingIds.has(member.user_id);
                  const followsMe = myFollowerIds.has(member.user_id);
                  const isFriend = iFollow && followsMe;
                  const mOwner =
                    member.is_owner || Boolean(verificationMap[member.user_id]?.is_owner);
                  const mDeveloper =
                    Boolean(member.is_developer) ||
                    Boolean(verificationMap[member.user_id]?.is_developer) ||
                    developerUserIds.includes(member.user_id);
                  const mVerified =
                    member.is_verified || Boolean(verificationMap[member.user_id]?.is_verified);

                  return (
                    <div
                      key={member.user_id}
                      className="p-3.5 rounded-2xl glass-subtle border border-black/8 dark:border-white/10 flex items-center justify-between gap-3"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectUser(member.user_id)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div className="relative shrink-0">
                          <UserAvatar
                            src={member.avatar_url}
                            name={member.display_name}
                            className="w-12 h-12 border border-[#DEC7CE] dark:border-zinc-700 shrink-0"
                            initialsClassName="text-sm font-semibold"
                          />
                          {member.is_online && (
                            <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-zinc-900" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-semibold truncate">
                              {member.display_name}
                            </span>
                            <UserBadges
                              isOwner={mOwner}
                              isDeveloper={mDeveloper}
                              isVerified={mVerified}
                              compact
                            />
                          </div>
                          <p className="text-xs font-mono text-[#6B5058] dark:text-zinc-400 truncate">
                            {isMe
                              ? 'You'
                              : isFriend
                                ? 'Mutual Friend'
                                : member.username
                                  ? `@${member.username}`
                                  : 'ONEWALL Member'}
                          </p>
                        </div>
                      </button>

                      {!isMe && (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={busyFollowUserId === member.user_id}
                            onClick={() => void handleToggleFollow(member.user_id)}
                            className={`px-3.5 py-2 text-xs font-semibold rounded-xl cursor-pointer ${
                              iFollow
                                ? 'glass-subtle text-[#4C0519] dark:text-rose-300'
                                : 'bg-[#881337] text-white hover:bg-[#6D102A]'
                            }`}
                          >
                            {isFriend ? 'Friends' : iFollow ? 'Following' : 'Follow'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onStartPrivateMessage(member.user_id)}
                            aria-label={`Message ${member.display_name}`}
                            className="p-2 rounded-xl glass-subtle text-[#4C0519] dark:text-zinc-200 cursor-pointer"
                          >
                            <MessageSquare className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : profileTab === 'photos' ? (
          /* ======================== 4. PHOTOS TAB ======================== */
          <ProfilePhotosTab
            photos={combinedPhotos}
            reactions={photoReactions}
            comments={photoComments}
            isLoading={isLoadingPhotos}
            isOwnProfile={isOwnProfile}
            currentUserId={user.id}
            profileDisplayName={activeProfile.display_name}
            onOpenUpload={() => {
              setUploadDefaultAlbumId(null);
              setIsUploadModalOpen(true);
            }}
            onOpenViewer={(filteredList, idx) =>
              setViewerState({ photos: filteredList, index: idx })
            }
            onPhotoUpdated={(updated) =>
              setUserPhotos((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
            }
            onPhotoDeleted={(photoId) =>
              setUserPhotos((prev) => prev.filter((p) => p.id !== photoId))
            }
            onSetAsAvatar={(photo) => void handleQuickSetPhotoAsMedia('avatar', photo)}
            onSetAsCover={(photo) => void handleQuickSetPhotoAsMedia('cover', photo)}
          />
        ) : (
          /* ======================== 5. ALBUMS TAB ======================== */
          <ProfileAlbumsTab
            albums={userAlbums}
            photos={combinedPhotos}
            isLoading={isLoadingPhotos}
            isOwnProfile={isOwnProfile}
            currentUserId={user.id}
            profileDisplayName={activeProfile.display_name}
            onAlbumCreated={(album) =>
              setUserAlbums((prev) => [album, ...prev.filter((a) => a.id !== album.id)])
            }
            onAlbumUpdated={(album) =>
              setUserAlbums((prev) => prev.map((a) => (a.id === album.id ? album : a)))
            }
            onAlbumDeleted={(albumId) => {
              setUserAlbums((prev) => prev.filter((a) => a.id !== albumId));
              setUserPhotos((prev) =>
                prev.map((p) => (p.album_id === albumId ? { ...p, album_id: null } : p)),
              );
            }}
            onPhotoUpdated={(updated) =>
              setUserPhotos((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
            }
            onOpenUploadForAlbum={(albumId) => {
              setUploadDefaultAlbumId(albumId);
              setIsUploadModalOpen(true);
            }}
            onOpenViewer={(albumPhotos, idx) =>
              setViewerState({ photos: albumPhotos, index: idx })
            }
          />
        )}
      </div>

      {/* Interactive Profile Media Editor Modal (Avatar Crop & Cover Drag-to-Position) */}
      {isOwnProfile && (
        <ProfileMediaEditorModal
          mode={mediaModalMode}
          user={user}
          isOwner={isOwner}
          isVerified={isVerified}
          currentProfile={{
            display_name: activeProfile.display_name,
            username: activeProfile.username,
            bio: activeProfile.bio,
            location: activeProfile.location,
            avatar_url: resolvedAvatarUrl,
            cover_url: resolvedCoverUrl,
            cover_position: coverPosition,
            banner_tone: activeProfile.banner_tone,
            name_changed_at: resolvedNameChangedAt,
          }}
          existingPhotos={combinedPhotos}
          onClose={() => setMediaModalMode(null)}
          onSaved={({ profile, updatedUser, coverPosition: nextPos }) => {
            setCoverPosition(nextPos);
            onProfileSaved(profile);
            if (updatedUser) onUserUpdated?.(updatedUser);
          }}
          onPhotoAdded={(created) => {
            setUserPhotos((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
          }}
          onServiceError={onServiceError}
        />
      )}

      {/* Multi-Photo Upload Modal */}
      {isOwnProfile && (
        <PhotoUploadModal
          isOpen={isUploadModalOpen}
          userId={user.id}
          albums={userAlbums}
          defaultAlbumId={uploadDefaultAlbumId}
          onClose={() => setIsUploadModalOpen(false)}
          onUploaded={(createdList) => {
            setUserPhotos((prev) => {
              const ids = new Set(createdList.map((c) => c.id));
              return [...createdList, ...prev.filter((p) => !ids.has(p.id))];
            });
          }}
          onAlbumCreated={(album) => {
            setUserAlbums((prev) => [album, ...prev.filter((a) => a.id !== album.id)]);
          }}
        />
      )}

      {/* Full-Screen Interactive Photo Viewer */}
      {viewerState && (
        <PhotoViewerModal
          photos={viewerState.photos}
          activeIndex={viewerState.index}
          owner={{
            user_id: activeProfile.user_id,
            display_name: activeProfile.display_name,
            avatar_url: resolvedAvatarUrl,
            is_owner: resolvedOwner,
            is_developer: resolvedDeveloper,
            is_verified: resolvedVerified,
          }}
          albums={userAlbums}
          reactions={photoReactions}
          comments={photoComments}
          currentUserId={user.id}
          currentUserName={displayName}
          currentUserAvatar={sanitizeWebsiteAvatarUrl(avatarUrl, user)}
          currentUserIsOwner={isOwner}
          currentUserIsVerified={isVerified}
          canDownload={
            isOwnProfile ||
            viewerState.photos[viewerState.index]?.privacy !== 'only_me'
          }
          onClose={() => setViewerState(null)}
          onChangeIndex={(nextIdx) =>
            setViewerState((prev) => (prev ? { ...prev, index: nextIdx } : null))
          }
          onPhotoUpdated={(updated) => {
            setUserPhotos((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
            setViewerState((prev) =>
              prev
                ? {
                    ...prev,
                    photos: prev.photos.map((p) => (p.id === updated.id ? updated : p)),
                  }
                : null,
            );
          }}
          onPhotoDeleted={(photoId) => {
            setUserPhotos((prev) => prev.filter((p) => p.id !== photoId));
            setViewerState((prev) => {
              if (!prev) return null;
              const remaining = prev.photos.filter((p) => p.id !== photoId);
              if (remaining.length === 0) return null;
              return {
                photos: remaining,
                index: Math.min(prev.index, remaining.length - 1),
              };
            });
          }}
          onEngagementChanged={() => void reloadEngagement(userPhotos)}
          onSetAsAvatar={
            isOwnProfile ? (photo) => void handleQuickSetPhotoAsMedia('avatar', photo) : undefined
          }
          onSetAsCover={
            isOwnProfile ? (photo) => void handleQuickSetPhotoAsMedia('cover', photo) : undefined
          }
          onOpenOriginalPost={onOpenFeedPost}
          onOpenProfile={onSelectUser}
        />
      )}

      <ReportModal
        target={reportTarget}
        reporterId={user.id}
        reporterName={displayName}
        onClose={() => setReportTarget(null)}
      />

      {isOwnProfile && (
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
          onOpenProfile={onSelectUser}
          onStoryCreated={onStoryCreated}
          onStoryDeleted={onStoryDeleted}
        />
      )}
    </div>
  );
}
