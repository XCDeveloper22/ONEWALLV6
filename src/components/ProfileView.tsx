import type { User } from '@supabase/supabase-js';
import {
  AlertCircle,
  Award,
  Ban,
  BookOpen,
  Calendar,
  Camera,
  Check,
  Compass,
  Copy,
  Crown,
  Database,
  Edit3,
  ExternalLink,
  FileText,
  Flag,
  Flame,
  Gamepad2,
  Globe2,
  Heart,
  HeartHandshake,
  HelpCircle,
  History,
  Image as ImageIcon,
  Link2,
  Loader2,
  Lock,
  MapPin,
  MessageSquare,
  PenLine,
  PhoneCall,
  Search,
  Send,
  Settings,
  Share2,
  ShoppingBag,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  Video,
  VolumeX,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { getWebsiteCoverUrl, sanitizeWebsiteAvatarUrl } from '../lib/identity';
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
import { createFeedPost, uploadFeedMediaFiles, validateFeedFile } from '../services/feedService';
import { useUserSafety } from '../services/moderationService';
import { fetchOnewallProfileByIdentifier } from '../services/profilePreviewService';
import { createUserStory } from '../services/storiesService';
import type { VerificationMap } from '../services/verificationService';
import type {
  AchievementBadgeCategory,
  AchievementBadgeIconKey,
  AchievementBadgeItem,
  AchievementBadgeTier,
  ProfileQaQuestionRecord,
  ProfileQaSettingsRecord,
  ProfileWallPostRecord,
  UserBadgeMetrics,
} from '../types/communityPlus';
import type { UserStoryRecord } from '../types/stories';
import {
  followUser,
  getNameChangeCooldownInfo,
  PROFILE_MEDIA_SETUP_SQL,
  type SocialSetupReason,
  unfollowUser,
  updateOwnProfile,
  updateOwnProfileMedia,
} from '../services/socialService';
import { type FeedPostRecord, isStoryPost } from '../types/feed';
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
import type {
  SpotifyPublicActivity,
  SpotifySelfStatus,
} from '../types/spotify';
import { ExpandableText } from './ExpandableText';
import { ReportModal, type ReportTargetRequest } from './ReportModal';
import { RichTextWithMentions } from './RichTextWithMentions';
import { UserBadges } from './RoleBadge';
import { SocialSetupCard } from './SocialSetupCard';
import { SpotifyProfileCard } from './SpotifyActivityCard';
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
  follows: UserFollowRecord[];
  feedPosts: FeedPostRecord[];
  feedComments?: FeedCommentRecord[];
  feedReactions?: FeedReactionRecord[];
  stories?: UserStoryRecord[];
  onlineUsers: OnlineUserPresence[];
  selectedUserId: string | null;
  setupReason: SocialSetupReason | null;
  errorBanner: string | null;
  spotifySelfStatus?: SpotifySelfStatus | null;
  spotifyActivities?: Record<string, SpotifyPublicActivity>;
  isSpotifyConnecting?: boolean;
  onConnectSpotify?: () => void;
  onRefreshSpotifyProfile?: (userId: string) => void;
  onSelectUser: (userId: string) => void;
  onStartPrivateMessage: (userId: string) => void;
  onStartPrivateCall?: (member: ResolvedMemberProfile, withVideo: boolean) => void;
  onOpenFeedPost: (postId: string) => void;
  onOpenSettings: () => void;
  onProfileSaved: (profile: UserProfileRecord) => void;
  onUserUpdated?: (user: User) => void;
  onFollowChanged: () => void;
  onPostCreated?: (post: FeedPostRecord) => void;
  onStoryCreated?: (story: UserStoryRecord) => void;
  onRetrySetup: () => void;
  onServiceError: (err: unknown) => void;
}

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
  follows,
  feedPosts,
  feedComments = [],
  feedReactions = [],
  stories = [],
  selectedUserId,
  setupReason,
  errorBanner,
  spotifySelfStatus = null,
  spotifyActivities,
  isSpotifyConnecting = false,
  onConnectSpotify,
  onRefreshSpotifyProfile,
  onSelectUser,
  onStartPrivateMessage,
  onStartPrivateCall,
  onOpenFeedPost,
  onOpenSettings,
  onProfileSaved,
  onUserUpdated,
  onFollowChanged,
  onPostCreated,
  onStoryCreated,
  onRetrySetup,
  onServiceError,
}: ProfileViewProps) {
  const { showToast } = useToast();
  const { safety, toggleBlockUser, toggleMuteUser } = useUserSafety(user.id);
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

  useEffect(() => {
    if (!isOwnProfile && activeProfile.user_id && !isProfileBlocked) {
      onRefreshSpotifyProfile?.(activeProfile.user_id);
    }
  }, [isOwnProfile, activeProfile.user_id, isProfileBlocked, onRefreshSpotifyProfile]);
  const resolvedAvatarUrl = sanitizeWebsiteAvatarUrl(
    activeProfile.avatar_url,
    isOwnProfile ? user : null,
  );
  const resolvedCoverUrl = activeProfile.cover_url;
  const resolvedNameChangedAt =
    activeProfile.name_changed_at || (isOwnProfile ? metaNameChangedAt : null) || null;
  const nameCooldown = useMemo(
    () => getNameChangeCooldownInfo(resolvedNameChangedAt),
    [resolvedNameChangedAt],
  );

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

  const [memberSearch, setMemberSearch] = useState('');
  const [directoryTab, setDirectoryTab] = useState<'friends' | 'followers' | 'following'>('friends');
  const [isEditing, setIsEditing] = useState(false);

  const [editName, setEditName] = useState(activeProfile.display_name);
  const [editUsername, setEditUsername] = useState(activeProfile.username);
  const [editBio, setEditBio] = useState(activeProfile.bio);
  const [editLocation, setEditLocation] = useState(activeProfile.location);
  const [editBanner, setEditBanner] = useState<BannerTone>(activeProfile.banner_tone);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [busyFollowUserId, setBusyFollowUserId] = useState<string | null>(null);

  // Facebook-style Click-to-Change Profile / Cover Photo & GIF Modal
  const [mediaModalMode, setMediaModalMode] = useState<'avatar' | 'cover' | null>(null);
  const [photoViewer, setPhotoViewer] = useState<{ url: string; title: string } | null>(null);
  const [timelineOrientations, setTimelineOrientations] = useState<
    Record<string, 'portrait' | 'landscape'>
  >({});
  const [mediaUrlInput, setMediaUrlInput] = useState('');
  const [mediaBannerTone, setMediaBannerTone] = useState<BannerTone>(activeProfile.banner_tone);
  const [stagedFile, setStagedFile] = useState<File | null>(null);
  const [stagedPreviewUrl, setStagedPreviewUrl] = useState<string | null>(null);
  const [isSavingMedia, setIsSavingMedia] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [showMediaSql, setShowMediaSql] = useState(false);
  const [copiedMediaSql, setCopiedMediaSql] = useState(false);
  const mediaFileInputRef = useRef<HTMLInputElement>(null);
  const directoryCardRef = useRef<HTMLDivElement>(null);

  const [rightTab, setRightTab] = useState<'timeline' | 'wall' | 'badges' | 'ama'>('timeline');
  const [wallPosts, setWallPosts] = useState<ProfileWallPostRecord[]>([]);
  const [isLoadingWall, setIsLoadingWall] = useState(false);
  const [wallDraft, setWallDraft] = useState('');
  const [isPostingWall, setIsPostingWall] = useState(false);

  const [streakDays, setStreakDays] = useState(1);
  const [badgeMetrics, setBadgeMetrics] = useState<UserBadgeMetrics>(EMPTY_USER_BADGE_METRICS);
  const [badgeStatusFilter, setBadgeStatusFilter] = useState<'all' | 'unlocked' | 'in-progress'>('all');
  const [badgeCategoryFilter, setBadgeCategoryFilter] = useState<'all' | AchievementBadgeCategory>('all');
  const badgesSectionRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    return () => {
      if (stagedPreviewUrl) {
        URL.revokeObjectURL(stagedPreviewUrl);
      }
    };
  }, [stagedPreviewUrl]);

  function openMediaModal(mode: 'avatar' | 'cover') {
    if (!isOwnProfile) return;
    if (stagedPreviewUrl) {
      URL.revokeObjectURL(stagedPreviewUrl);
    }
    setStagedFile(null);
    setStagedPreviewUrl(null);
    setMediaError(null);
    setMediaBannerTone(activeProfile.banner_tone);
    setMediaUrlInput(mode === 'avatar' ? resolvedAvatarUrl || '' : resolvedCoverUrl || '');
    setShowMediaSql(false);
    setCopiedMediaSql(false);
    setMediaModalMode(mode);
  }

  function closeMediaModal() {
    if (isSavingMedia) return;
    if (stagedPreviewUrl) {
      URL.revokeObjectURL(stagedPreviewUrl);
    }
    setStagedFile(null);
    setStagedPreviewUrl(null);
    setMediaError(null);
    setMediaModalMode(null);
  }

  function handleSelectMediaFile(file: File | null) {
    if (!file) return;
    setMediaError(null);
    const check = validateFeedFile(file);
    if ('error' in check) {
      setMediaError(check.error);
      return;
    }
    if (check.type !== 'image') {
      setMediaError('Please choose a photo or animated GIF file (.gif, .png, .jpg, .webp).');
      return;
    }
    if (stagedPreviewUrl) {
      URL.revokeObjectURL(stagedPreviewUrl);
    }
    setStagedFile(file);
    setStagedPreviewUrl(URL.createObjectURL(file));
  }

  async function handleSaveMediaModal(removeExisting = false) {
    if (!mediaModalMode || isSavingMedia) return;
    setIsSavingMedia(true);
    setMediaError(null);

    try {
      let nextUrl = removeExisting ? '' : mediaUrlInput.trim();

      if (!removeExisting && stagedFile) {
        const uploaded = await uploadFeedMediaFiles(user.id, [stagedFile]);
        if (uploaded[0]?.url) {
          nextUrl = uploaded[0].url;
        }
      } else if (!removeExisting && nextUrl && !/^https?:\/\//i.test(nextUrl)) {
        throw new Error('Please enter a valid image or GIF URL starting with https:// or upload a file.');
      }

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
        avatarUrl: mediaModalMode === 'avatar' ? nextUrl : undefined,
        coverUrl: mediaModalMode === 'cover' ? nextUrl : undefined,
        bannerTone: mediaModalMode === 'cover' ? mediaBannerTone : undefined,
      });

      onProfileSaved(res.profile);
      if (res.updatedUser) {
        onUserUpdated?.(res.updatedUser);
      }
      setMediaModalMode(null);
      if (stagedPreviewUrl) {
        URL.revokeObjectURL(stagedPreviewUrl);
      }
      setStagedFile(null);
      setStagedPreviewUrl(null);
      setSaveSuccess(true);
      showToast({
        type: 'success',
        title: mediaModalMode === 'cover' ? 'Cover photo updated' : 'Profile photo updated',
      });
      window.setTimeout(() => setSaveSuccess(false), 2500);
    } catch (err) {
      if (err instanceof Error && err.name === 'SocialSetupError') {
        onServiceError(err);
        setMediaModalMode(null);
      } else {
        setMediaError(err instanceof Error ? err.message : 'Could not update photo.');
      }
    } finally {
      setIsSavingMedia(false);
    }
  }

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
    setRightTab('timeline');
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

      const drawWrapped = (text: string, x: number, startY: number, maxW: number, lineH: number, maxLines: number, color: string, font: string) => {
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

      const afterQ = drawWrapped(`"${question}"`, 96, 370, 528, 44, 5, '#FFFFFF', 'bold 34px Georgia, serif');
      drawWrapped(answer, 96, Math.max(afterQ + 60, 630), 528, 42, 8, '#FCE7F3', '500 30px sans-serif');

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

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-transparent text-[#1C1014] dark:text-zinc-100">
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

      {/* Facebook Profile Top Cover & Identity Header */}
      <section className="bg-white/70 dark:bg-zinc-900/65 backdrop-blur-xl border-b border-black/[0.06] dark:border-white/[0.08] shadow-[0_4px_20px_-6px_rgba(15,23,42,0.06)]">
        <div className="max-w-7xl mx-auto">
          <div
            onClick={
              isOwnProfile
                ? () => openMediaModal('cover')
                : resolvedCoverUrl
                  ? () =>
                      setPhotoViewer({
                        url: resolvedCoverUrl,
                        title: `${activeProfile.display_name}'s Cover Photo`,
                      })
                  : undefined
            }
            role={isOwnProfile || resolvedCoverUrl ? 'button' : undefined}
            tabIndex={isOwnProfile || resolvedCoverUrl ? 0 : undefined}
            onKeyDown={
              isOwnProfile
                ? (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openMediaModal('cover');
                    }
                  }
                : resolvedCoverUrl
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setPhotoViewer({
                          url: resolvedCoverUrl,
                          title: `${activeProfile.display_name}'s Cover Photo`,
                        });
                      }
                    }
                  : undefined
            }
            aria-label={
              isOwnProfile
                ? 'Change cover photo or GIF'
                : resolvedCoverUrl
                  ? `View ${activeProfile.display_name}'s cover photo`
                  : undefined
            }
            className={`group h-36 sm:h-52 lg:h-64 bg-gradient-to-r ${BANNER_GRADIENTS[activeProfile.banner_tone]} relative z-0 overflow-hidden px-4 sm:px-7 py-3.5 sm:py-4 flex items-start justify-between gap-2 sm:rounded-b-2xl ${
              isOwnProfile
                ? 'cursor-pointer'
                : resolvedCoverUrl
                  ? 'cursor-zoom-in'
                  : ''
            }`}
          >
            {resolvedCoverUrl && (
              <img
                src={resolvedCoverUrl}
                alt={`${activeProfile.display_name} cover`}
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover"
              />
            )}
            {resolvedCoverUrl && (
              <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-black/35 pointer-events-none" />
            )}

            <div className="relative z-10 inline-flex items-center gap-1.5 text-xs font-mono text-white/95 bg-black/40 backdrop-blur-[2px] px-2.5 py-1 rounded-lg">
              {activeProfile.is_online ? (
                <>
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  <span>Online now</span>
                </>
              ) : (
                <>
                  <Globe2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>ONEWALL Member</span>
                </>
              )}
            </div>

            {isOwnProfile ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  openMediaModal('cover');
                }}
                className="relative z-10 inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs sm:text-sm font-semibold text-[#1C1014] bg-white/95 hover:bg-white rounded-lg shadow-sm transition-all cursor-pointer"
              >
                <Camera className="w-4 h-4 text-[#881337]" aria-hidden="true" />
                <span>{resolvedCoverUrl ? 'Edit Cover / GIF' : 'Add Cover / GIF'}</span>
              </button>
            ) : (
              <div className="relative z-10 flex items-center gap-2">
                {resolvedCoverUrl && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPhotoViewer({
                        url: resolvedCoverUrl,
                        title: `${activeProfile.display_name}'s Cover Photo`,
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs sm:text-sm font-semibold text-white bg-black/45 hover:bg-black/65 backdrop-blur-[2px] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <ImageIcon className="w-4 h-4" aria-hidden="true" />
                    <span>View Cover</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectUser(user.id);
                  }}
                  className="px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#4C0519] bg-white hover:bg-[#FFF1F2] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
                >
                  Back to My Profile
                </button>
              </div>
            )}
          </div>

          <div className="relative z-10 px-4 sm:px-7 pb-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="flex flex-col sm:flex-row sm:items-end gap-4 min-w-0">
                <div className="relative z-10 -mt-14 sm:-mt-16 w-28 h-28 sm:w-36 sm:h-36 shrink-0">
                  {isOwnProfile ? (
                    <button
                      type="button"
                      onClick={() => openMediaModal('avatar')}
                      aria-label="Change profile photo or GIF"
                      title="Click to change profile photo or GIF"
                      className="group relative w-full h-full rounded-full overflow-hidden border-4 border-white bg-white shadow-md cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#881337]"
                    >
                      {resolvedAvatarUrl ? (
                        <img
                          src={resolvedAvatarUrl}
                          alt={activeProfile.display_name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full bg-gradient-to-br from-[#580B1F] to-[#9F1239] text-white text-3xl font-serif font-semibold flex items-center justify-center">
                          {getInitials(activeProfile.display_name)}
                        </div>
                      )}
                      <span className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-semibold gap-1">
                        <Camera className="w-4 h-4" aria-hidden="true" />
                        <span>Change</span>
                      </span>
                    </button>
                  ) : resolvedAvatarUrl ? (
                    <button
                      type="button"
                      onClick={() =>
                        setPhotoViewer({
                          url: resolvedAvatarUrl,
                          title: `${activeProfile.display_name}'s Profile Photo`,
                        })
                      }
                      aria-label={`View ${activeProfile.display_name}'s profile photo`}
                      title="Click to view profile photo"
                      className="w-full h-full rounded-full overflow-hidden border-4 border-white bg-white shadow-md cursor-zoom-in focus:outline-none focus-visible:ring-2 focus-visible:ring-[#881337]"
                    >
                      <img
                        src={resolvedAvatarUrl}
                        alt={activeProfile.display_name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ) : (
                    <div className="w-full h-full rounded-full bg-gradient-to-br from-[#580B1F] to-[#9F1239] text-white text-3xl font-serif font-semibold flex items-center justify-center border-4 border-white shadow-md">
                      {getInitials(activeProfile.display_name)}
                    </div>
                  )}

                  {isOwnProfile && (
                    <button
                      type="button"
                      onClick={() => openMediaModal('avatar')}
                      aria-label="Edit profile photo or GIF"
                      className="absolute bottom-1 right-1 w-9 h-9 rounded-full glass-subtle hover:bg-white/85 dark:hover:bg-zinc-800/80 text-[#1C1014] dark:text-zinc-100 border-2 border-white dark:border-zinc-900 shadow-md flex items-center justify-center cursor-pointer"
                    >
                      <Camera className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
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
                  <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm font-medium text-[#5C434B] dark:text-zinc-400">
                    <button
                      type="button"
                      onClick={() => {
                        setDirectoryTab('friends');
                        directoryCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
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
                        directoryCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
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
                        directoryCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                      }}
                      className="hover:text-[#881337] dark:hover:text-rose-400 hover:underline cursor-pointer tabular-nums"
                    >
                      {followingIds.size} following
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
                        setRightTab('badges');
                        badgesSectionRef.current?.scrollIntoView({
                          behavior: 'smooth',
                          block: 'start',
                        });
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 text-xs font-semibold text-[#1C1014] dark:text-zinc-100 cursor-pointer transition-colors"
                    >
                      <Trophy className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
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
                    <button
                      type="button"
                      onClick={() => setIsEditing((prev) => !prev)}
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
                    <button
                      type="button"
                      onClick={() => void handleCopyProfileLink()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[42px] text-sm font-semibold text-[#4C0519] dark:text-rose-300 glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Share2 className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                      <span>Copy Link</span>
                    </button>
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[42px] text-sm font-semibold text-[#4C0519] dark:text-zinc-100 glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Settings className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                      <span>Settings</span>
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

                    {onStartPrivateCall && !isProfileBlocked && (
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
                  Their timeline posts and messages are hidden while blocked.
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

      {/* Facebook 2-Column Profile Body: Left Intro + Friends · Right Posts */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start pb-8">
        {/* Left Column: Intro · Edit Profile · People & Friends */}
        <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-5">
          {/* Intro Card */}
          <div className="glass-surface rounded-2xl p-4 sm:p-5 space-y-3.5">
            <h2 className="text-lg font-bold text-[#1C1014] dark:text-zinc-100">Intro</h2>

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
              isOwnProfile && (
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
                      onClick={() => openMediaModal('avatar')}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#4C0519] dark:text-rose-200 glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 rounded-xl cursor-pointer transition-colors"
                    >
                      <Camera className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                      <span>Change Profile Photo / GIF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openMediaModal('cover')}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#4C0519] dark:text-rose-200 glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 rounded-xl cursor-pointer transition-colors"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                      <span>Change Cover Photo / GIF</span>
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
                      {isSavingProfile && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      )}
                      <span>Save Profile</span>
                    </button>
                  </div>
                </form>
              )
            )}
          </div>

          {!isProfileBlocked && (
            <SpotifyProfileCard
              isOwnProfile={isOwnProfile}
              targetName={activeProfile.display_name}
              selfStatus={isOwnProfile ? spotifySelfStatus : null}
              publicActivity={!isOwnProfile ? spotifyActivities?.[activeProfile.user_id] : null}
              isConnecting={isSpotifyConnecting}
              onConnect={onConnectSpotify}
              onOpenSettings={onOpenSettings}
            />
          )}

          {/* Friends & Following Directory Card */}
          <div
            ref={directoryCardRef}
            className="glass-surface rounded-2xl p-4 sm:p-5 space-y-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Users className="w-5 h-5 text-[#881337] dark:text-rose-400 shrink-0" aria-hidden="true" />
                <h2 className="text-lg font-bold text-[#1C1014] dark:text-zinc-100 truncate">
                  {directoryTab === 'friends' ? 'Friends' : 'Following'}
                </h2>
              </div>
              <span className="text-xs sm:text-sm font-mono font-semibold text-[#6B5058] dark:text-zinc-400 tabular-nums shrink-0">
                {directoryMembers.length}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1 p-1 glass-subtle rounded-xl">
              <button
                type="button"
                onClick={() => setDirectoryTab('friends')}
                className={`py-1.5 px-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer tabular-nums ${
                  directoryTab === 'friends'
                    ? 'bg-white/90 dark:bg-zinc-900/90 text-[#881337] dark:text-rose-300 shadow-xs backdrop-blur-md'
                    : 'text-[#5C434B] dark:text-zinc-400 hover:text-[#1C1014] dark:hover:text-white'
                }`}
              >
                Friends ({mutualFriendIds.size})
              </button>
              <button
                type="button"
                onClick={() => setDirectoryTab('followers')}
                className={`py-1.5 px-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer tabular-nums ${
                  directoryTab === 'followers'
                    ? 'bg-white/90 dark:bg-zinc-900/90 text-[#881337] dark:text-rose-300 shadow-xs backdrop-blur-md'
                    : 'text-[#5C434B] dark:text-zinc-400 hover:text-[#1C1014] dark:hover:text-white'
                }`}
              >
                Followers ({followerIds.size})
              </button>
              <button
                type="button"
                onClick={() => setDirectoryTab('following')}
                className={`py-1.5 px-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer tabular-nums ${
                  directoryTab === 'following'
                    ? 'bg-white/90 dark:bg-zinc-900/90 text-[#881337] dark:text-rose-300 shadow-xs backdrop-blur-md'
                    : 'text-[#5C434B] dark:text-zinc-400 hover:text-[#1C1014] dark:hover:text-white'
                }`}
              >
                Following ({followingIds.size})
              </button>
            </div>

            <div className="relative">
              <Search
                className="w-4 h-4 text-[#8E737B] dark:text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder={
                  directoryTab === 'friends'
                    ? 'Search mutual friends...'
                    : directoryTab === 'followers'
                      ? 'Search followers...'
                      : 'Search following...'
                }
                className="w-full pl-10 pr-3.5 py-2 min-h-[40px] text-sm glass-input focus:border-[#881337] dark:focus:border-rose-400 focus:outline-none rounded-full text-[#1C1014] dark:text-zinc-100 placeholder:text-[#8E737B] dark:placeholder:text-zinc-500"
              />
            </div>

            <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
              {directoryMembers.length === 0 ? (
                <p className="text-sm text-[#6B5058] dark:text-zinc-400 text-center py-6 px-2 leading-relaxed">
                  {memberSearch.trim()
                    ? `No matching ${directoryTab === 'friends' ? 'friends' : 'following'} found.`
                    : directoryTab === 'friends'
                      ? 'No friends yet. Follow members who follow you back to add mutual friends.'
                      : 'Not following anyone yet.'}
                </p>
              ) : (
                directoryMembers.map((member) => {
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
                      className={`p-3 rounded-xl border transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                        member.user_id === activeProfile.user_id
                          ? 'bg-[#881337]/10 dark:bg-rose-500/15 border-[#881337]/30 dark:border-rose-400/30 backdrop-blur-md'
                          : 'glass-subtle hover:bg-white/75 dark:hover:bg-zinc-800/75'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectUser(member.user_id)}
                        className="flex items-start sm:items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div className="relative shrink-0">
                          {member.avatar_url ? (
                            <img
                              src={member.avatar_url}
                              alt={member.display_name}
                              referrerPolicy="no-referrer"
                              className="w-10 h-10 rounded-full object-cover border border-[#DEC7CE] dark:border-zinc-700"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#580B1F] to-[#9F1239] text-white text-xs font-semibold flex items-center justify-center">
                              {getInitials(member.display_name)}
                            </div>
                          )}
                          {member.is_online && (
                            <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-zinc-900" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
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
                          <p className="text-xs font-mono text-[#6B5058] dark:text-zinc-400 break-words">
                            {isMe ? (
                              'You'
                            ) : isFriend ? (
                              'Mutual Friend'
                            ) : member.username ? (
                              `@${member.username}`
                            ) : (
                              'ONEWALL Member'
                            )}
                          </p>
                        </div>
                      </button>

                      {!isMe && (
                        <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                          <button
                            type="button"
                            disabled={busyFollowUserId === member.user_id}
                            onClick={() => void handleToggleFollow(member.user_id)}
                            className={`flex-1 sm:flex-initial px-3.5 py-1.5 min-h-[40px] sm:min-h-[36px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                              iFollow
                                ? 'glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 text-[#4C0519] dark:text-rose-300'
                                : 'bg-[#881337] text-white hover:bg-[#6D102A]'
                            }`}
                          >
                            {isFriend ? 'Friends' : iFollow ? 'Following' : 'Follow'}
                          </button>
                          <button
                            type="button"
                            onClick={() => onStartPrivateMessage(member.user_id)}
                            aria-label={`Message ${member.display_name}`}
                            className="p-2 min-h-[40px] min-w-[40px] sm:min-h-[36px] sm:min-w-[36px] flex items-center justify-center rounded-lg glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 text-[#4C0519] dark:text-zinc-200 hover:border-[#881337] cursor-pointer shrink-0"
                          >
                            <MessageSquare className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Timeline, Profile Wall, Badges & Streaks, Anonymous Q&A */}
        <div ref={badgesSectionRef} className="lg:col-span-7 space-y-4">
          {/* Section Tabs + Streak / Badge Summary */}
          <div className="glass-surface rounded-2xl p-3 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {(
                  [
                    { id: 'timeline', label: `Timeline (${isProfileBlocked ? 0 : userPublicPosts.length})` },
                    { id: 'wall', label: `Profile Wall (${wallPosts.length})` },
                    { id: 'badges', label: `Badges (${unlockedBadgesCount}/${achievementBadges.length})` },
                    { id: 'ama', label: 'Ask Me Anything' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setRightTab(tab.id)}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors tabular-nums ${
                      rightTab === tab.id
                        ? 'bg-[#881337] text-white shadow-xs'
                        : 'glass-subtle text-[#5C434B] dark:text-zinc-300 hover:text-[#1C1014] dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <span className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-amber-700 dark:text-amber-300 tabular-nums shrink-0">
                <Flame className="w-4 h-4 text-amber-500" aria-hidden="true" />
                {streakDays}d streak
              </span>
            </div>
          </div>

          {/* "On This Day" Memories Highlight */}
          {!isProfileBlocked && rightTab === 'timeline' && onThisDayMemories.length > 0 && (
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

          {isProfileBlocked ? (
            <div className="glass-surface rounded-2xl p-10 text-center text-sm sm:text-base text-[#6B5058] dark:text-zinc-400 shadow-[0_1px_2px_rgba(28,16,20,0.05)]">
              Posts and interactions from blocked accounts are hidden.
            </div>
          ) : rightTab === 'wall' ? (
            /* ======================== PROFILE WALL TAB ======================== */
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
                <div className="glass-surface rounded-2xl p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-xs text-[#5C434B] dark:text-zinc-300">
                    <Lock className="w-4 h-4 text-[#881337] dark:text-rose-400 shrink-0" aria-hidden="true" />
                    <span>
                      Follow {activeProfile.display_name} and become mutual friends to write on their Profile Wall.
                    </span>
                  </div>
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
                  {wallPosts.map((wp) => (
                    <article
                      key={wp.id}
                      className="glass-surface rounded-2xl p-4 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectUser(wp.author_id)}
                          className="flex items-center gap-2.5 text-left cursor-pointer"
                        >
                          {wp.author_avatar ? (
                            <img
                              src={wp.author_avatar}
                              alt={wp.author_name}
                              referrerPolicy="no-referrer"
                              className="w-8 h-8 rounded-full object-cover border border-[#DEC7CE]"
                            />
                          ) : (
                            <span className="w-8 h-8 rounded-full bg-[#881337] text-white text-xs font-bold flex items-center justify-center">
                              {getInitials(wp.author_name)}
                            </span>
                          )}
                          <div>
                            <p className="text-sm font-semibold">{wp.author_name}</p>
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
                  ))}
                </div>
              )}
            </div>
          ) : rightTab === 'badges' ? (
            /* ======================== ACHIEVEMENT BADGES & STREAKS TAB ======================== */
            <div className="space-y-4">
              {/* Hero Rank, XP Progress, Streak & Live Sync Header */}
              <div className="glass-surface rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-3.5">
                    <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500 to-[#881337] text-white flex items-center justify-center shrink-0 shadow-sm">
                      <Trophy className="w-6 h-6" aria-hidden="true" />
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

                {/* Level XP Progress Bar */}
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

                {/* Live Arcade High Scores Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1">
                  {[
                    { label: 'Tetris', value: badgeMetrics.tetrisBest },
                    { label: 'Stickman', value: badgeMetrics.stickmanBest },
                    { label: '2048', value: badgeMetrics.puzzle2048Best },
                    { label: 'Snake', value: badgeMetrics.snakeBest },
                    { label: 'Memory', value: badgeMetrics.memoryBest },
                  ].map((g) => (
                    <div
                      key={g.label}
                      className="px-2.5 py-2 rounded-xl glass-subtle flex flex-col gap-0.5"
                    >
                      <span className="text-[10px] font-mono uppercase tracking-wide text-[#6B5058] dark:text-zinc-400">
                        {g.label}
                      </span>
                      <span className="text-xs font-mono font-bold text-[#1C1014] dark:text-zinc-100 tabular-nums">
                        {g.value.toLocaleString()} pts
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Next Closest Milestones ("Almost There") */}
              {closestMilestones.length > 0 && (
                <div className="glass-surface rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#881337] dark:text-rose-300">
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Next Closest Milestones</span>
                    </span>
                    <span className="text-[11px] font-mono text-[#6B5058] dark:text-zinc-400">
                      Updates live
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
                              className="h-full rounded-full bg-[#881337] transition-all duration-500"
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

              {/* Status & Category Filter Bar */}
              <div className="glass-surface rounded-2xl p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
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
                        className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors tabular-nums ${
                          badgeStatusFilter === statusTab.id
                            ? 'bg-[#881337] text-white'
                            : 'glass-subtle text-[#5C434B] dark:text-zinc-300 hover:text-[#1C1014] dark:hover:text-white'
                        }`}
                      >
                        {statusTab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {(
                    ['all', 'Community', 'Social', 'Study', 'Arcade', 'Market', 'Streak'] as const
                  ).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setBadgeCategoryFilter(cat)}
                      className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                        badgeCategoryFilter === cat
                          ? 'bg-black/85 text-white dark:bg-white dark:text-zinc-950'
                          : 'glass-subtle text-[#5C434B] dark:text-zinc-300 hover:text-[#1C1014] dark:hover:text-white'
                      }`}
                    >
                      {cat === 'all' ? 'All Categories' : cat}
                    </button>
                  ))}
                </div>
              </div>

              {/* Tiered Milestone Badges Grid */}
              {filteredBadges.length === 0 ? (
                <div className="glass-surface rounded-2xl p-6 text-center text-sm text-[#5C434B] dark:text-zinc-400">
                  No milestones match this filter yet.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {filteredBadges.map((badge: AchievementBadgeItem) => {
                    const pct = Math.min(
                      100,
                      Math.round(
                        (badge.progressCurrent / Math.max(1, badge.progressTarget)) * 100,
                      ),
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

                    const renderIcon = (key: AchievementBadgeIconKey) => {
                      switch (key) {
                        case 'flame':
                          return <Flame className="w-4 h-4" aria-hidden="true" />;
                        case 'message':
                          return <MessageSquare className="w-4 h-4" aria-hidden="true" />;
                        case 'users':
                          return <Users className="w-4 h-4" aria-hidden="true" />;
                        case 'heart':
                          return <Heart className="w-4 h-4" aria-hidden="true" />;
                        case 'book':
                          return <BookOpen className="w-4 h-4" aria-hidden="true" />;
                        case 'gamepad':
                          return <Gamepad2 className="w-4 h-4" aria-hidden="true" />;
                        case 'trophy':
                          return <Trophy className="w-4 h-4" aria-hidden="true" />;
                        case 'bag':
                          return <ShoppingBag className="w-4 h-4" aria-hidden="true" />;
                        case 'calendar':
                          return <Calendar className="w-4 h-4" aria-hidden="true" />;
                        case 'sparkles':
                          return <Sparkles className="w-4 h-4" aria-hidden="true" />;
                        case 'compass':
                          return <Compass className="w-4 h-4" aria-hidden="true" />;
                        case 'help':
                          return <HelpCircle className="w-4 h-4" aria-hidden="true" />;
                        case 'camera':
                          return <Camera className="w-4 h-4" aria-hidden="true" />;
                        case 'crown':
                          return <Crown className="w-4 h-4" aria-hidden="true" />;
                        case 'pen':
                          return <PenLine className="w-4 h-4" aria-hidden="true" />;
                        default:
                          return <Award className="w-4 h-4" aria-hidden="true" />;
                      }
                    };

                    return (
                      <div
                        key={badge.id}
                        className={`p-4 rounded-xl border space-y-2.5 transition-all ${
                          badge.unlocked
                            ? `glass-surface ${tStyle.ring}`
                            : 'glass-subtle opacity-85'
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
                              {renderIcon(badge.iconKey)}
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-bold truncate">{badge.title}</p>
                              <p className="text-[11px] font-mono uppercase text-[#6B5058] dark:text-zinc-400">
                                {badge.category} · {badge.unlocked ? 'Unlocked' : 'In Progress'}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <span
                              className={`px-2 py-0.5 rounded-md border text-[10px] font-mono font-semibold ${tStyle.chip}`}
                            >
                              {tStyle.label}
                            </span>
                            <span className="px-1.5 py-0.5 rounded-md glass-subtle text-[10px] font-mono font-bold text-[#881337] dark:text-rose-300 tabular-nums">
                              +{badge.xp}
                            </span>
                          </div>
                        </div>

                        <p className="text-xs text-[#5C434B] dark:text-zinc-400 leading-relaxed">
                          {badge.description}
                        </p>

                        <div className="space-y-1">
                          <div className="h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${
                                badge.unlocked ? 'bg-emerald-600' : 'bg-[#881337]'
                              }`}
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
              )}
            </div>
          ) : rightTab === 'ama' ? (
            /* ======================== ANONYMOUS Q&A INBOX (AMA) TAB ======================== */
            <div className="space-y-4">
              {isOwnProfile && (
                <div className="glass-surface rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="font-serif text-base font-bold">Anonymous Q&amp;A Inbox Settings</h3>
                      <p className="text-xs text-[#5C434B] dark:text-zinc-400">
                        Allow members to send anonymous questions you can answer on your Profile, Feed, or 24h Story.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isSavingQa}
                      onClick={() => void handleToggleAmaSetting(!qaSettings.ama_enabled)}
                      className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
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
                      className="flex-1 min-h-[38px] px-3 rounded-xl glass-input text-xs text-[#1C1014] dark:text-zinc-100 focus:outline-none focus:border-[#881337] dark:focus:border-rose-400"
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
                    className="w-full rounded-xl glass-input px-3.5 py-2.5 text-sm text-[#1C1014] dark:text-zinc-100 focus:outline-none focus:border-[#881337] dark:focus:border-rose-400"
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
                      <div
                        key={q.id}
                        className="glass-surface rounded-2xl p-4 space-y-3"
                      >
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
                                setAnswerDraftById((prev) => ({ ...prev, [q.id]: e.target.value }))
                              }
                              rows={2}
                              placeholder="Write your reply..."
                              className="w-full rounded-xl glass-input px-3 py-2 text-sm text-[#1C1014] dark:text-zinc-100 focus:outline-none focus:border-[#881337] dark:focus:border-rose-400"
                            />
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={!draft.trim() || isAnswering}
                                onClick={() => void handleAnswerAma(q, 'profile')}
                                className="min-h-[36px] px-3 rounded-xl glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 text-xs font-semibold cursor-pointer disabled:opacity-50"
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
          ) : userPublicPosts.length === 0 ? (
            <div className="glass-surface rounded-2xl p-10 text-center text-sm sm:text-base text-[#6B5058] dark:text-zinc-400 shadow-[0_1px_2px_rgba(28,16,20,0.05)]">
              No public feed posts yet.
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
                        <span>ONEWALL Owner Official Post</span>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {resolvedAvatarUrl ? (
                          <img
                            src={resolvedAvatarUrl}
                            alt={activeProfile.display_name}
                            referrerPolicy="no-referrer"
                            className="w-9 h-9 rounded-full object-cover border border-[#DEC7CE] shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#580B1F] to-[#9F1239] text-white text-xs font-semibold flex items-center justify-center shrink-0">
                            {getInitials(activeProfile.display_name)}
                          </div>
                        )}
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
                                setPhotoViewer({
                                  url: img.url,
                                  title: post.caption || `${activeProfile.display_name}'s photo`,
                                })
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

      {/* Facebook-style Change Profile Photo / Cover Photo & GIF Modal */}
      {mediaModalMode && isOwnProfile && (
        <div
          onClick={closeMediaModal}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-md flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={
            mediaModalMode === 'avatar' ? 'Change profile photo or GIF' : 'Change cover photo or GIF'
          }
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg glass-modal rounded-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-black/[0.06] dark:border-white/[0.08] glass-bar flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="font-serif text-lg font-semibold text-[#1C1014] dark:text-zinc-100">
                  {mediaModalMode === 'avatar'
                    ? 'Update Profile Photo or GIF'
                    : 'Update Cover Photo or GIF'}
                </h2>
              </div>
              <button
                type="button"
                onClick={closeMediaModal}
                disabled={isSavingMedia}
                aria-label="Close modal"
                className="p-2 text-[#5C434B] dark:text-zinc-300 hover:text-[#1C1014] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 rounded-lg cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Live Preview */}
              {mediaModalMode === 'cover' ? (
                <div
                  className={`relative h-36 sm:h-44 rounded-xl overflow-hidden border border-black/10 dark:border-white/10 bg-gradient-to-r ${BANNER_GRADIENTS[mediaBannerTone]}`}
                >
                  {(stagedPreviewUrl || mediaUrlInput.trim()) && (
                    <img
                      src={stagedPreviewUrl || mediaUrlInput.trim()}
                      alt="Cover preview"
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
              ) : (
                <div className="flex items-center justify-center py-2">
                  <div className="w-28 h-28 rounded-full overflow-hidden border-4 border-white/80 dark:border-white/15 bg-gradient-to-br from-[#580B1F] to-[#9F1239] shadow-md flex items-center justify-center">
                    {stagedPreviewUrl || mediaUrlInput.trim() ? (
                      <img
                        src={stagedPreviewUrl || mediaUrlInput.trim()}
                        alt="Profile preview"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-2xl font-serif font-semibold text-white">
                        {getInitials(activeProfile.display_name)}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {/* Upload Image / Animated GIF */}
              <div className="space-y-2">
                <input
                  ref={mediaFileInputRef}
                  type="file"
                  accept="image/*,.gif"
                  className="hidden"
                  onChange={(e) => {
                    handleSelectMediaFile(e.target.files?.[0] ?? null);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={isSavingMedia}
                  onClick={() => mediaFileInputRef.current?.click()}
                  className="w-full py-2.5 px-4 min-h-[44px] rounded-xl border-2 border-dashed border-[#DEC7CE] dark:border-white/15 hover:border-[#881337] dark:hover:border-rose-400 glass-subtle hover:bg-white/75 dark:hover:bg-zinc-800/75 text-sm font-semibold text-[#4C0519] dark:text-rose-200 flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <Upload className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                  <span>
                    {stagedFile
                      ? 'GIF / Photo ready — choose another'
                      : 'Upload Photo or Animated GIF'}
                  </span>
                </button>
              </div>

              {/* Paste GIF or Image URL */}
              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-[#5C434B] dark:text-zinc-300 mb-1.5">
                  <Link2 className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                  <span>Or paste Image / GIF URL</span>
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <ImageIcon
                      className="w-4 h-4 text-[#8E737B] dark:text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="url"
                      value={mediaUrlInput}
                      onChange={(e) => {
                        if (stagedPreviewUrl) {
                          URL.revokeObjectURL(stagedPreviewUrl);
                          setStagedPreviewUrl(null);
                        }
                        setStagedFile(null);
                        setMediaUrlInput(e.target.value);
                      }}
                      placeholder="https://media.giphy.com/.../cover.gif"
                      disabled={isSavingMedia}
                      className="w-full pl-9 pr-3 py-2 min-h-[40px] text-sm glass-input text-[#1C1014] dark:text-zinc-100 focus:border-[#881337] dark:focus:border-rose-400 rounded-xl focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {mediaModalMode === 'cover' && (
                <div>
                  <label className="block text-xs font-semibold text-[#5C434B] dark:text-zinc-300 mb-1.5">
                    Fallback Cover Gradient
                  </label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(['maroon', 'rosewood', 'obsidian', 'crimson'] as const).map((tone) => (
                      <button
                        key={tone}
                        type="button"
                        onClick={() => setMediaBannerTone(tone)}
                        className={`py-2 px-2 text-xs font-medium rounded-lg border transition-all cursor-pointer ${
                          mediaBannerTone === tone
                            ? 'border-[#881337] dark:border-rose-400 bg-[#881337]/12 dark:bg-rose-500/15 text-[#4C0519] dark:text-rose-200 font-semibold backdrop-blur-md'
                            : 'glass-subtle text-[#5C434B] dark:text-zinc-300 hover:bg-white/75 dark:hover:bg-zinc-800/75'
                        }`}
                      >
                        {BANNER_LABELS[tone].split(' ')[0]}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {mediaError && (
                <p
                  role="alert"
                  className="text-xs text-red-700 dark:text-red-300 bg-red-500/10 backdrop-blur-md border border-red-400/25 rounded-lg px-3 py-2"
                >
                  {mediaError}
                </p>
              )}

              {(isOwner || Boolean(mediaError)) && (
                <div className="rounded-xl glass-subtle px-3 py-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5C434B] dark:text-zinc-300">
                      <Database className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                      <span>Supabase Profile &amp; Cover SQL</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowMediaSql((prev) => !prev)}
                      className="text-xs font-semibold text-[#881337] dark:text-rose-300 hover:underline cursor-pointer"
                    >
                      {showMediaSql ? 'Hide SQL' : 'View SQL'}
                    </button>
                  </div>
                  {showMediaSql && (
                    <div className="space-y-2">
                      <pre className="max-h-36 overflow-auto rounded-lg bg-[#240912] p-2.5 text-[10px] leading-relaxed font-mono text-rose-50">
                        {PROFILE_MEDIA_SETUP_SQL}
                      </pre>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard
                            .writeText(PROFILE_MEDIA_SETUP_SQL)
                            .then(() => {
                              setCopiedMediaSql(true);
                              window.setTimeout(() => setCopiedMediaSql(false), 1800);
                            })
                            .catch(() => {});
                        }}
                        className="min-h-[34px] px-3 rounded-lg bg-[#881337] hover:bg-[#4C0519] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedMediaSql ? (
                          <>
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Copied SQL</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Copy Profile &amp; Cover SQL</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
                {(mediaModalMode === 'cover' ? resolvedCoverUrl : resolvedAvatarUrl) ? (
                  <button
                    type="button"
                    disabled={isSavingMedia}
                    onClick={() => void handleSaveMediaModal(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-semibold text-red-700 dark:text-red-300 bg-red-500/12 hover:bg-red-500/20 border border-red-400/25 rounded-xl cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Remove {mediaModalMode === 'cover' ? 'Cover' : 'Photo'}</span>
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    disabled={isSavingMedia}
                    onClick={closeMediaModal}
                    className="px-4 py-2 min-h-[40px] text-xs font-semibold text-[#5C434B] dark:text-zinc-300 glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 rounded-xl cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isSavingMedia}
                    onClick={() => void handleSaveMediaModal(false)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] text-xs font-semibold text-white bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 rounded-xl cursor-pointer disabled:opacity-60"
                  >
                    {isSavingMedia && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    )}
                    <span>Save Changes</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {photoViewer && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex flex-col items-center justify-center p-4"
          onClick={() => setPhotoViewer(null)}
        >
          <div
            className="w-full max-w-4xl flex items-center justify-between gap-3 mb-3 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-sm sm:text-base font-semibold truncate">{photoViewer.title}</p>
            <button
              type="button"
              onClick={() => setPhotoViewer(null)}
              aria-label="Close photo viewer"
              className="p-2 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
          <img
            src={photoViewer.url}
            alt={photoViewer.title}
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[82vh] rounded-2xl object-contain shadow-2xl border border-white/15"
          />
        </div>
      )}
      <ReportModal
        target={reportTarget}
        reporterId={user.id}
        reporterName={displayName}
        onClose={() => setReportTarget(null)}
      />
    </div>
  );
}
