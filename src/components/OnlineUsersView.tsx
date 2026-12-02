import {
  BadgeCheck,
  MessageSquare,
  PhoneCall,
  RefreshCw,
  Search,
  UserCheck,
  UserIcon,
  UserPlus,
  Users,
  Video,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useViewport } from '../hooks/useViewport';
import { isDeveloperEmail, isOwnerEmail } from '../lib/identity';
import type { VerificationMap } from '../services/verificationService';
import type {
  OnlineUserPresence,
  OnlineUsersFilterMode,
  WorkspaceSection,
} from '../types/presence';
import type { BannerTone, UserFollowRecord } from '../types/social';
import type { SpotifyPublicActivity } from '../types/spotify';
import type { ResolvedMemberProfile } from './ProfileView';
import { UserBadges } from './RoleBadge';
import { SpotifyOnlineRowBadge } from './SpotifyActivityCard';

const CARD_BANNER_GRADIENTS: Record<BannerTone, string> = {
  maroon: 'from-[#4C0519] via-[#7F1D1D] to-[#9F1239]',
  rosewood: 'from-[#3B0A18] via-[#6D102A] to-[#BE123C]',
  obsidian: 'from-[#1C1014] via-[#4C0519] to-[#2D141B]',
  crimson: 'from-[#580B1F] via-[#9F1239] to-[#E11D48]',
};

interface OnlineUsersViewProps {
  currentUserId: string;
  isCurrentUserOwner: boolean;
  isCurrentUserDeveloper?: boolean;
  isCurrentUserVerified: boolean;
  developerUserIds?: string[];
  verificationMap: VerificationMap;
  membersMap?: Record<string, ResolvedMemberProfile>;
  follows: UserFollowRecord[];
  users: OnlineUserPresence[];
  isConnected: boolean;
  isRefreshing: boolean;
  filterMode: OnlineUsersFilterMode;
  searchQuery: string;
  selectedUserId: string | null;
  spotifyActivities?: Record<string, SpotifyPublicActivity>;
  hideOwnSpotifyInOnline?: boolean;
  onSearchChange: (value: string) => void;
  onFilterChange: (mode: OnlineUsersFilterMode) => void;
  onSelectUser: (userId: string) => void;
  onRefresh: () => void;
  onOpenVerifyModal: () => void;
  onOpenProfile: (userId: string) => void;
  onStartPrivateMessage: (userId: string) => void;
  onStartPrivateCall?: (member: ResolvedMemberProfile, withVideo: boolean) => void;
  onToggleFollow: (targetUserId: string) => void;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

const SECTION_LABELS: Record<WorkspaceSection, string> = {
  chat: 'In World Chat',
  messages: 'In Private Messages',
  online: 'In Online',
  feed: 'In ONEWALL Feed',
  groups: 'In Study Circles',
  events: 'In Events & Calendar',
  tutoring: 'In Peer Tutoring',
  confessions: 'In Confessions',
  polls: 'In Polls & Votes',
  saved: 'In Saved Posts',
  marketplace: 'In Marketplace',
  suggestions: 'In Suggestion Box',
  'lost-found': 'In Lost & Found',
  live: 'In Live Streams',
  reviewer: 'Studying in AI Reviewer',
  ai: 'Exploring AI Suite',
  games: 'Playing Mini Games',
  profile: 'Viewing Profiles',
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

function formatTimeOnly(iso: string): string {
  if (!iso) return 'Just now';
  try {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return 'Just now';
  }
}

function FacebookMobileAvatar({
  avatarUrl,
  bannerTone,
  name,
  isOnline,
}: {
  avatarUrl: string | null;
  bannerTone: BannerTone;
  name: string;
  isOnline: boolean;
}) {
  const [avatarFailed, setAvatarFailed] = useState(false);

  return (
    <div className="relative w-14 h-14 shrink-0">
      {avatarUrl && !avatarFailed ? (
        <img
          src={avatarUrl}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setAvatarFailed(true)}
          className="w-full h-full rounded-full object-cover border border-zinc-200 dark:border-zinc-700"
        />
      ) : (
        <div
          className={`w-full h-full rounded-full bg-gradient-to-br ${CARD_BANNER_GRADIENTS[bannerTone]} flex items-center justify-center border border-black/10 dark:border-white/10`}
        >
          <span className="text-white text-base font-bold">{getInitials(name)}</span>
        </div>
      )}
      <span
        className={`absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full ring-[3px] ring-white dark:ring-zinc-900 ${
          isOnline ? 'bg-[#31A24C]' : 'bg-zinc-400 dark:bg-zinc-500'
        }`}
        aria-hidden="true"
      />
    </div>
  );
}

function FacebookCardPhoto({
  avatarUrl,
  coverUrl,
  bannerTone,
  name,
  isOnline,
}: {
  avatarUrl: string | null;
  coverUrl: string;
  bannerTone: BannerTone;
  name: string;
  isOnline: boolean;
}) {
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);

  return (
    <div className="relative w-full aspect-square overflow-hidden bg-zinc-100 dark:bg-zinc-800">
      {avatarUrl && !avatarFailed ? (
        <img
          src={avatarUrl}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setAvatarFailed(true)}
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      ) : coverUrl && !coverFailed ? (
        <div className="relative w-full h-full">
          <img
            src={coverUrl}
            alt={name}
            referrerPolicy="no-referrer"
            onError={() => setCoverFailed(true)}
            className="w-full h-full object-cover opacity-50 blur-[1px]"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/20 to-black/15 flex items-center justify-center">
            <span className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-gradient-to-br from-[#580B1F] to-[#9F1239] text-white text-xl sm:text-2xl font-bold flex items-center justify-center ring-4 ring-white/85 dark:ring-zinc-900 shadow-lg">
              {getInitials(name)}
            </span>
          </div>
        </div>
      ) : (
        <div
          className={`w-full h-full bg-gradient-to-br ${CARD_BANNER_GRADIENTS[bannerTone]} flex items-center justify-center`}
        >
          <span className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-white/15 backdrop-blur-xs border border-white/25 text-white text-xl sm:text-2xl font-bold flex items-center justify-center shadow-md">
            {getInitials(name)}
          </span>
        </div>
      )}

      {/* Subtle Facebook-style Active / Offline Pill */}
      <span
        className={`absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold backdrop-blur-md shadow-xs ${
          isOnline
            ? 'bg-zinc-950/70 text-white'
            : 'bg-zinc-950/55 text-zinc-200'
        }`}
      >
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${
            isOnline ? 'bg-[#31A24C]' : 'bg-zinc-400'
          }`}
          aria-hidden="true"
        />
        <span>{isOnline ? 'Online' : 'Offline'}</span>
      </span>
    </div>
  );
}

export function OnlineUsersView({
  currentUserId,
  isCurrentUserOwner,
  isCurrentUserDeveloper = false,
  isCurrentUserVerified,
  developerUserIds,
  verificationMap,
  membersMap,
  follows,
  users,
  isConnected,
  isRefreshing,
  filterMode,
  searchQuery,
  selectedUserId,
  spotifyActivities,
  hideOwnSpotifyInOnline = false,
  onSearchChange,
  onFilterChange,
  onSelectUser,
  onRefresh,
  onOpenVerifyModal,
  onOpenProfile,
  onStartPrivateMessage,
  onStartPrivateCall,
  onToggleFollow,
}: OnlineUsersViewProps) {
  const viewport = useViewport();
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const myFollowingIds = useMemo(
    () => new Set(follows.filter((f) => f.follower_id === currentUserId).map((f) => f.following_id)),
    [follows, currentUserId],
  );
  const myFollowerIds = useMemo(
    () => new Set(follows.filter((f) => f.following_id === currentUserId).map((f) => f.follower_id)),
    [follows, currentUserId],
  );

  useEffect(() => {
    if (!selectedUserId) return;
    const node = cardRefs.current[selectedUserId];
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [selectedUserId]);

  const directoryEntries = useMemo(() => {
    const onlineById = new Map<string, OnlineUserPresence>();
    for (const u of users) {
      onlineById.set(u.user_id, u);
    }

    type DirectoryPerson = {
      user_id: string;
      display_name: string;
      email: string;
      username: string;
      avatar_url: string | null;
      cover_url: string;
      banner_tone: BannerTone;
      is_owner: boolean;
      is_developer: boolean;
      is_verified: boolean;
      is_online: boolean;
      active_section?: WorkspaceSection;
      online_at?: string;
    };

    const list: DirectoryPerson[] = [];
    const seen = new Set<string>();

    for (const u of users) {
      seen.add(u.user_id);
      const resolved = membersMap?.[u.user_id];
      list.push({
        user_id: u.user_id,
        display_name: resolved?.display_name || u.display_name,
        email: resolved?.email || u.email,
        username: resolved?.username || '',
        avatar_url: resolved?.avatar_url || u.avatar_url,
        cover_url: resolved?.cover_url || u.cover_url || '',
        banner_tone: resolved?.banner_tone ?? u.banner_tone ?? 'maroon',
        is_owner: Boolean(u.is_owner || resolved?.is_owner),
        is_developer: Boolean(u.is_developer || resolved?.is_developer),
        is_verified: Boolean(u.is_verified || resolved?.is_verified),
        is_online: true,
        active_section: u.active_section,
        online_at: u.online_at,
      });
    }

    if (membersMap) {
      for (const member of Object.values(membersMap)) {
        if (!member.user_id || seen.has(member.user_id)) continue;
        seen.add(member.user_id);
        const isSelfOfflineFallback = member.user_id === currentUserId;
        const onlineMatch = onlineById.get(member.user_id);
        const isOnline = isSelfOfflineFallback || Boolean(onlineMatch);
        list.push({
          user_id: member.user_id,
          display_name: member.display_name || 'ONEWALL Member',
          email: member.email || '',
          username: member.username || '',
          avatar_url: member.avatar_url || null,
          cover_url: member.cover_url || '',
          banner_tone: member.banner_tone ?? 'maroon',
          is_owner: Boolean(member.is_owner),
          is_developer: Boolean(member.is_developer),
          is_verified: Boolean(member.is_verified),
          is_online: isOnline,
          active_section: isOnline ? onlineMatch?.active_section ?? 'feed' : undefined,
          online_at: isOnline ? onlineMatch?.online_at : undefined,
        });
      }
    }

    return list.sort((a, b) => {
      if (a.user_id === currentUserId) return -1;
      if (b.user_id === currentUserId) return 1;
      if (a.is_online !== b.is_online) return a.is_online ? -1 : 1;
      if (a.is_owner !== b.is_owner) return a.is_owner ? -1 : 1;
      return a.display_name.localeCompare(b.display_name);
    });
  }, [users, membersMap, currentUserId]);

  const onlineCount = useMemo(
    () => directoryEntries.filter((p) => p.is_online).length,
    [directoryEntries],
  );
  const offlineCount = useMemo(
    () => directoryEntries.filter((p) => !p.is_online).length,
    [directoryEntries],
  );

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return directoryEntries.filter((u) => {
      if (filterMode === 'online' && !u.is_online) return false;
      if (filterMode === 'offline' && u.is_online) return false;
      if (!q) return true;
      const activity = u.is_online && u.active_section
        ? SECTION_LABELS[u.active_section].toLowerCase()
        : 'offline';
      return (
        u.display_name.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        activity.includes(q)
      );
    });
  }, [directoryEntries, filterMode, searchQuery]);

  const friendsOnlineCount = useMemo(
    () =>
      directoryEntries.filter(
        (u) =>
          u.is_online &&
          u.user_id !== currentUserId &&
          myFollowingIds.has(u.user_id) &&
          myFollowerIds.has(u.user_id),
      ).length,
    [directoryEntries, currentUserId, myFollowingIds, myFollowerIds],
  );

  const filterTabs = [
    { id: 'online' as const, label: 'Online', count: onlineCount, icon: Wifi },
    { id: 'offline' as const, label: 'Offline', count: offlineCount, icon: WifiOff },
  ];

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden overscroll-y-contain bg-[#F0F2F5] dark:bg-zinc-950 text-[#1C1014] dark:text-zinc-100">
      {/* Facebook Mobile Header (Online / Offline Pills + Search) */}
      <div className="md:hidden shrink-0 bg-white dark:bg-zinc-900 border-b border-zinc-200/80 dark:border-zinc-800 px-3.5 pt-3 pb-3 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <h1 className="text-[24px] font-bold tracking-tight text-zinc-950 dark:text-zinc-50 leading-none">
              Online
            </h1>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              <span
                className={`inline-flex rounded-full h-2 w-2 ${
                  isConnected ? 'bg-[#31A24C]' : 'bg-amber-400'
                }`}
                aria-hidden="true"
              />
              <span>{isConnected ? 'Live' : 'Syncing'}</span>
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isCurrentUserVerified && !isCurrentUserOwner && (
              <button
                type="button"
                onClick={onOpenVerifyModal}
                className="h-9 px-3 rounded-full bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <BadgeCheck className="w-3.5 h-3.5 fill-sky-500 text-white" aria-hidden="true" />
                <span>Verify</span>
              </button>
            )}
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              aria-label="Sync online members"
              className="w-9 h-9 rounded-full bg-[#E4E6EB] dark:bg-zinc-800 hover:bg-[#D8DADF] dark:hover:bg-zinc-700 text-zinc-900 dark:text-zinc-100 inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-60 shrink-0"
            >
              <RefreshCw
                className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-emerald-600 dark:text-emerald-400' : ''}`}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>

        {/* Facebook Mobile Segmented Pill Tabs: Online | Offline */}
        <div
          className="flex items-center gap-2"
          role="tablist"
          aria-label="Filter members by online or offline status"
        >
          {filterTabs.map((tab) => {
            const active = filterMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onFilterChange(tab.id)}
                className={`px-4 py-2 min-h-[38px] rounded-full inline-flex items-center gap-2 text-[15px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#881337]/12 text-[#881337] dark:bg-emerald-500/20 dark:text-emerald-300'
                    : 'bg-[#E4E6EB] dark:bg-zinc-800 text-zinc-900 dark:text-zinc-200 hover:bg-[#D8DADF] dark:hover:bg-zinc-700'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    tab.id === 'online'
                      ? active
                        ? 'bg-[#31A24C]'
                        : 'bg-emerald-600 dark:bg-emerald-400'
                      : 'bg-zinc-500 dark:bg-zinc-400'
                  }`}
                  aria-hidden="true"
                />
                <span>{tab.label}</span>
                <span className="text-[13px] font-bold tabular-nums opacity-80">
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Facebook-style Search Bar */}
        <div className="relative">
          <Search
            className="w-4 h-4 text-zinc-500 dark:text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={`Search ${filterMode === 'online' ? 'online' : 'offline'} members...`}
            aria-label="Search members"
            className="w-full pl-9 pr-4 py-2 min-h-[40px] text-[15px] bg-[#F0F2F5] dark:bg-zinc-800/90 border border-transparent focus:border-[#881337] dark:focus:border-emerald-500 focus:bg-white dark:focus:bg-zinc-900 focus:outline-none rounded-full text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 dark:placeholder:text-zinc-400 transition-colors"
          />
        </div>
      </div>

      {/* Desktop / Tablet Facebook-style Left Sidebar */}
      <aside className="hidden md:block w-full lg:w-80 xl:w-[340px] lg:shrink-0 bg-white dark:bg-zinc-900 border-b lg:border-b-0 lg:border-r border-zinc-200/80 dark:border-zinc-800 p-4 sm:p-5 space-y-4 lg:overflow-y-auto">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
              Online
            </h1>
            <div className="mt-1 inline-flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              <span
                className={`inline-flex rounded-full h-2 w-2 ${
                  isConnected ? 'bg-[#31A24C]' : 'bg-amber-400'
                }`}
                aria-hidden="true"
              />
              <span>{isConnected ? 'Live presence connected' : 'Syncing presence...'}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            aria-label="Sync online members"
            className="w-10 h-10 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-60 shrink-0"
          >
            <RefreshCw
              className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-emerald-600 dark:text-emerald-400' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search
            className="w-4 h-4 text-zinc-500 dark:text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search people..."
            aria-label="Search active users"
            className="w-full pl-9 pr-4 py-2.5 min-h-[42px] text-[15px] bg-[#F0F2F5] dark:bg-zinc-800/80 border border-transparent focus:border-[#881337] dark:focus:border-emerald-500 focus:bg-white dark:focus:bg-zinc-900 focus:outline-none rounded-full text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 dark:placeholder:text-zinc-400 transition-colors"
          />
        </div>

        {/* Filter Menu Rows: Online & Offline only */}
        <div className="grid grid-cols-2 lg:grid-cols-1 gap-1.5" role="tablist" aria-label="Filter members by online status">
          {filterTabs.map((tab) => {
            const active = filterMode === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onFilterChange(tab.id)}
                className={`px-3 py-2.5 min-h-[44px] rounded-xl flex items-center justify-between gap-2 text-[15px] font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#F0F2F5] dark:bg-emerald-500/15 text-[#881337] dark:text-emerald-300'
                    : 'text-zinc-800 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/70'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`w-9 h-9 rounded-full inline-flex items-center justify-center shrink-0 ${
                      active
                        ? 'bg-[#881337] dark:bg-emerald-600 text-white'
                        : 'bg-zinc-200/80 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <span className="truncate">{tab.label}</span>
                </span>
                <span className="text-xs font-mono font-bold tabular-nums text-zinc-500 dark:text-zinc-400">
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="hidden lg:block pt-3 border-t border-zinc-200/80 dark:border-zinc-800 space-y-2 text-[14px]">
          <div className="flex items-center justify-between">
            <span className="text-zinc-600 dark:text-zinc-400">Mutual Friends Online</span>
            <span className="font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
              {friendsOnlineCount}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-zinc-600 dark:text-zinc-400">Following Online</span>
            <span className="font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">
              {
                users.filter(
                  (u) => u.user_id !== currentUserId && myFollowingIds.has(u.user_id),
                ).length
              }
            </span>
          </div>
        </div>

        {!isCurrentUserVerified && !isCurrentUserOwner && (
          <button
            type="button"
            onClick={onOpenVerifyModal}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] text-[14px] font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/50 hover:bg-sky-100 dark:hover:bg-sky-900/50 border border-sky-200 dark:border-sky-800/60 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
          >
            <BadgeCheck className="w-4 h-4 fill-sky-500 text-white" aria-hidden="true" />
            <span>Get Verified</span>
          </button>
        )}
      </aside>

      {/* Main Content Area: Facebook Mobile Rows (< md) + Facebook Desktop Grid (>= md) */}
      <div className="lg:flex-1 min-w-0 lg:min-h-0 lg:overflow-y-auto p-3 sm:p-6">
        <div className="mb-3 sm:mb-4 flex items-center justify-between gap-2 px-0.5">
          <h2 className="text-[18px] sm:text-xl font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <span>{filterMode === 'offline' ? 'Offline' : 'Online Now'}</span>
            <span className="text-sm font-semibold text-zinc-500 dark:text-zinc-400 tabular-nums">
              ({filteredUsers.length})
            </span>
          </h2>
          {filterMode === 'online' && friendsOnlineCount > 0 && (
            <span className="md:hidden text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
              {friendsOnlineCount} {friendsOnlineCount === 1 ? 'friend' : 'friends'} active
            </span>
          )}
        </div>

        {filteredUsers.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
            className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl px-6 py-14 text-center shadow-xs"
          >
            <div className="w-12 h-12 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center mx-auto mb-4">
              <Users className="w-6 h-6 text-[#881337] dark:text-rose-400" aria-hidden="true" />
            </div>
            <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100 mb-1.5">
              {filterMode === 'offline'
                ? 'No offline members matching'
                : 'No online members matching'}
            </h2>
            <p className="text-[15px] text-zinc-600 dark:text-zinc-400">
              Try clearing your search or switching between Online and Offline.
            </p>
          </motion.div>
        ) : (
          <>
            {/* Mobile Facebook-Style Horizontal People Rows */}
            <div className="md:hidden space-y-2 pb-24">
              {filteredUsers.map((person) => {
                const isSelf = person.user_id === currentUserId;
                const resolvedMember = membersMap?.[person.user_id];
                const personIsOwner =
                  person.is_owner ||
                  isOwnerEmail(person.email) ||
                  Boolean(verificationMap[person.user_id]?.is_owner);
                const personIsDeveloper =
                  Boolean(person.is_developer) ||
                  isDeveloperEmail(person.email) ||
                  Boolean(verificationMap[person.user_id]?.is_developer) ||
                  Boolean(developerUserIds?.includes(person.user_id)) ||
                  Boolean(resolvedMember?.is_developer) ||
                  (isSelf && isCurrentUserDeveloper);
                const personIsVerified =
                  person.is_verified || Boolean(verificationMap[person.user_id]?.is_verified);

                const iFollow = myFollowingIds.has(person.user_id);
                const followsMe = myFollowerIds.has(person.user_id);
                const isFriend = iFollow && followsMe;
                const memberCoverUrl = resolvedMember?.cover_url || person.cover_url || '';
                const memberBannerTone =
                  resolvedMember?.banner_tone ?? person.banner_tone ?? 'maroon';

                const subtitleText = person.is_online
                  ? person.active_section
                    ? SECTION_LABELS[person.active_section]
                    : person.online_at
                      ? `Active since ${formatTimeOnly(person.online_at)}`
                      : 'Active now'
                  : isFriend
                    ? 'Friends'
                    : followsMe
                      ? 'Follows you'
                      : person.username
                        ? `@${person.username}`
                        : 'Offline';

                return (
                  <div
                    key={person.user_id}
                    onClick={() => onOpenProfile(person.user_id)}
                    className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-3.5 flex flex-col gap-3 shadow-[0_1px_2px_rgba(0,0,0,0.05)] cursor-pointer active:scale-[0.995] transition-transform"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <FacebookMobileAvatar
                        avatarUrl={person.avatar_url}
                        bannerTone={memberBannerTone}
                        name={person.display_name}
                        isOnline={person.is_online}
                      />

                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0 flex-1">
                            <span className="text-[15.5px] font-bold text-zinc-950 dark:text-zinc-50 break-words leading-snug">
                              {person.display_name}
                            </span>
                            <UserBadges
                              isOwner={personIsOwner}
                              isDeveloper={personIsDeveloper}
                              isVerified={personIsVerified}
                              compact
                            />
                          </div>
                          <span
                            className={`text-[11px] font-semibold shrink-0 pt-0.5 ${
                              person.is_online
                                ? 'text-[#31A24C] dark:text-emerald-400'
                                : 'text-zinc-500 dark:text-zinc-400'
                            }`}
                          >
                            {person.is_online ? 'Online' : 'Offline'}
                          </span>
                        </div>

                        <p className="text-[13px] text-zinc-600 dark:text-zinc-400 break-words mt-0.5 leading-snug">
                          {isSelf ? (
                            <span className="font-semibold text-[#881337] dark:text-rose-400">
                              You · {subtitleText}
                            </span>
                          ) : (
                            subtitleText
                          )}
                        </p>

                        {!(isSelf && hideOwnSpotifyInOnline) && (
                          <SpotifyOnlineRowBadge activity={spotifyActivities?.[person.user_id]} />
                        )}
                      </div>
                    </div>

                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex flex-wrap items-center gap-2"
                    >
                      {isSelf ? (
                        <button
                          type="button"
                          onClick={() => onOpenProfile(person.user_id)}
                          className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#E4E6EB] hover:bg-[#D8DADF] dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-900 dark:text-zinc-100 text-[14px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <UserIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>View Profile</span>
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onToggleFollow(person.user_id)}
                            className={`flex-1 basis-[120px] min-h-[42px] px-3.5 rounded-xl text-[14px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                              iFollow
                                ? 'bg-[#E4E6EB] hover:bg-[#D8DADF] dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-900 dark:text-zinc-100'
                                : 'bg-[#881337] hover:bg-[#6D102A] text-white'
                            }`}
                          >
                            {iFollow ? (
                              <UserCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                            ) : (
                              <UserPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
                            )}
                            <span>
                              {isFriend
                                ? 'Friends'
                                : iFollow
                                  ? 'Following'
                                  : followsMe
                                    ? 'Follow Back'
                                    : 'Follow'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => onStartPrivateMessage(person.user_id)}
                            className="flex-1 basis-[108px] min-h-[42px] px-3.5 rounded-xl bg-[#E4E6EB] hover:bg-[#D8DADF] dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-900 dark:text-zinc-100 text-[14px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <MessageSquare className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>Message</span>
                          </button>

                          {onStartPrivateCall && person.is_online && (
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                title={`Voice call ${person.display_name}`}
                                aria-label={`Voice call ${person.display_name}`}
                                onClick={() =>
                                  onStartPrivateCall(
                                    resolvedMember ?? {
                                      user_id: person.user_id,
                                      display_name: person.display_name,
                                      username: '',
                                      bio: '',
                                      location: '',
                                      avatar_url: person.avatar_url ?? '',
                                      cover_url: memberCoverUrl,
                                      banner_tone: memberBannerTone,
                                      is_owner: personIsOwner,
                                      is_developer: personIsDeveloper,
                                      is_verified: personIsVerified,
                                      is_online: true,
                                    },
                                    false,
                                  )
                                }
                                className="w-[42px] h-[42px] inline-flex items-center justify-center rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shrink-0 cursor-pointer transition-colors"
                              >
                                <PhoneCall className="w-4 h-4" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                title={`Video call ${person.display_name}`}
                                aria-label={`Video call ${person.display_name}`}
                                onClick={() =>
                                  onStartPrivateCall(
                                    resolvedMember ?? {
                                      user_id: person.user_id,
                                      display_name: person.display_name,
                                      username: '',
                                      bio: '',
                                      location: '',
                                      avatar_url: person.avatar_url ?? '',
                                      cover_url: memberCoverUrl,
                                      banner_tone: memberBannerTone,
                                      is_owner: personIsOwner,
                                      is_developer: personIsDeveloper,
                                      is_verified: personIsVerified,
                                      is_online: true,
                                    },
                                    true,
                                  )
                                }
                                className="w-[42px] h-[42px] inline-flex items-center justify-center rounded-xl bg-[#881337] hover:bg-[#9F1239] text-white shrink-0 cursor-pointer transition-colors"
                              >
                                <Video className="w-4 h-4" aria-hidden="true" />
                              </button>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop & Tablet Facebook-Style Card Grid */}
            <div className="hidden md:grid md:grid-cols-3 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3.5 pb-20">
              <AnimatePresence initial={false}>
                {filteredUsers.map((person) => {
                  const isSelf = person.user_id === currentUserId;
                  const isSelected = !viewport.isMobile && person.user_id === selectedUserId;
                  const resolvedMember = membersMap?.[person.user_id];
                  const personIsOwner =
                    person.is_owner ||
                    isOwnerEmail(person.email) ||
                    Boolean(verificationMap[person.user_id]?.is_owner);
                  const personIsDeveloper =
                    Boolean(person.is_developer) ||
                    isDeveloperEmail(person.email) ||
                    Boolean(verificationMap[person.user_id]?.is_developer) ||
                    Boolean(developerUserIds?.includes(person.user_id)) ||
                    Boolean(resolvedMember?.is_developer) ||
                    (isSelf && isCurrentUserDeveloper);
                  const personIsVerified =
                    person.is_verified || Boolean(verificationMap[person.user_id]?.is_verified);

                  const iFollow = myFollowingIds.has(person.user_id);
                  const followsMe = myFollowerIds.has(person.user_id);
                  const isFriend = iFollow && followsMe;
                  const memberCoverUrl = resolvedMember?.cover_url || person.cover_url || '';
                  const memberBannerTone =
                    resolvedMember?.banner_tone ?? person.banner_tone ?? 'maroon';

                  const subtitleText = person.is_online
                    ? person.active_section
                      ? SECTION_LABELS[person.active_section]
                      : person.online_at
                        ? `Active since ${formatTimeOnly(person.online_at)}`
                        : 'Active now'
                    : isFriend
                      ? 'Friends'
                      : followsMe
                        ? 'Follows you'
                        : person.username
                          ? `@${person.username}`
                          : 'Member';

                  return (
                    <motion.div
                      key={person.user_id}
                      ref={(el) => {
                        cardRefs.current[person.user_id] = el;
                      }}
                      layout="position"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.97 }}
                      transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                      onClick={() => onSelectUser(person.user_id)}
                      className={`group w-full text-left bg-white dark:bg-zinc-900 border rounded-xl overflow-hidden transition-all shadow-[0_1px_2px_rgba(0,0,0,0.08)] hover:shadow-md flex flex-col justify-between ${
                        isSelected
                          ? 'border-[#881337]/60 dark:border-emerald-500/70 ring-2 ring-[#881337]/15 dark:ring-emerald-500/20'
                          : 'border-zinc-200/90 dark:border-zinc-800'
                      }`}
                    >
                      {/* Top Square Facebook-style Profile Photo */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenProfile(person.user_id);
                        }}
                        aria-label={`Open ${person.display_name}'s profile`}
                        className="w-full text-left block focus:outline-none cursor-pointer"
                      >
                        <FacebookCardPhoto
                          avatarUrl={person.avatar_url}
                          coverUrl={memberCoverUrl}
                          bannerTone={memberBannerTone}
                          name={person.display_name}
                          isOnline={person.is_online}
                        />
                      </button>

                      {/* Facebook-style Card Body: Name + Subtitle + Stacked Action Buttons */}
                      <div className="p-3 flex-1 flex flex-col justify-between gap-2.5">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenProfile(person.user_id);
                            }}
                            className="w-full text-left flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0 cursor-pointer group/name"
                          >
                            <span className="text-[15.5px] font-bold text-zinc-900 dark:text-zinc-100 break-words group-hover/name:underline leading-snug">
                              {person.display_name}
                            </span>
                            <UserBadges
                              isOwner={personIsOwner}
                              isDeveloper={personIsDeveloper}
                              isVerified={personIsVerified}
                              compact
                            />
                          </button>

                          <p className="mt-0.5 text-[13px] text-zinc-600 dark:text-zinc-400 break-words leading-snug">
                            {isSelf ? (
                              <span className="font-semibold text-[#881337] dark:text-rose-400">
                                You · {subtitleText}
                              </span>
                            ) : (
                              subtitleText
                            )}
                          </p>

                          {!(isSelf && hideOwnSpotifyInOnline) && (
                            <SpotifyOnlineRowBadge activity={spotifyActivities?.[person.user_id]} />
                          )}
                        </div>

                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="flex flex-col gap-1.5"
                        >
                          {isSelf ? (
                            <button
                              type="button"
                              onClick={() => onOpenProfile(person.user_id)}
                              className="w-full min-h-[38px] px-3 rounded-lg bg-[#E4E6EB] hover:bg-[#D8DADF] dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-900 dark:text-zinc-100 text-[14px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <UserIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
                              <span>View Profile</span>
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => onToggleFollow(person.user_id)}
                                className={`w-full min-h-[38px] px-3 rounded-lg text-[14px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                                  iFollow
                                    ? 'bg-[#E4E6EB] hover:bg-[#D8DADF] dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-900 dark:text-zinc-100'
                                    : 'bg-[#881337] hover:bg-[#6D102A] text-white'
                                }`}
                              >
                                {iFollow ? (
                                  <UserCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                                ) : (
                                  <UserPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
                                )}
                                <span>
                                  {isFriend
                                    ? 'Friends'
                                    : iFollow
                                      ? 'Following'
                                      : followsMe
                                        ? 'Follow Back'
                                        : 'Follow'}
                                </span>
                              </button>

                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => onStartPrivateMessage(person.user_id)}
                                  className="flex-1 basis-[104px] min-h-[38px] px-2.5 rounded-lg bg-[#E4E6EB] hover:bg-[#D8DADF] dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-900 dark:text-zinc-100 text-[14px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                                >
                                  <MessageSquare className="w-4 h-4 shrink-0" aria-hidden="true" />
                                  <span>Message</span>
                                </button>

                                {onStartPrivateCall && person.is_online && (
                                  <>
                                    <button
                                      type="button"
                                      title={`Voice call ${person.display_name}`}
                                      aria-label={`Voice call ${person.display_name}`}
                                      onClick={() =>
                                        onStartPrivateCall(
                                          resolvedMember ?? {
                                            user_id: person.user_id,
                                            display_name: person.display_name,
                                            username: '',
                                            bio: '',
                                            location: '',
                                            avatar_url: person.avatar_url ?? '',
                                            cover_url: memberCoverUrl,
                                            banner_tone: memberBannerTone,
                                            is_owner: personIsOwner,
                                            is_developer: personIsDeveloper,
                                            is_verified: personIsVerified,
                                            is_online: true,
                                          },
                                          false,
                                        )
                                      }
                                      className="w-[38px] h-[38px] inline-flex items-center justify-center rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shrink-0 cursor-pointer transition-colors"
                                    >
                                      <PhoneCall className="w-4 h-4" aria-hidden="true" />
                                    </button>
                                    <button
                                      type="button"
                                      title={`Video call ${person.display_name}`}
                                      aria-label={`Video call ${person.display_name}`}
                                      onClick={() =>
                                        onStartPrivateCall(
                                          resolvedMember ?? {
                                            user_id: person.user_id,
                                            display_name: person.display_name,
                                            username: '',
                                            bio: '',
                                            location: '',
                                            avatar_url: person.avatar_url ?? '',
                                            cover_url: memberCoverUrl,
                                            banner_tone: memberBannerTone,
                                            is_owner: personIsOwner,
                                            is_developer: personIsDeveloper,
                                            is_verified: personIsVerified,
                                            is_online: true,
                                          },
                                          true,
                                        )
                                      }
                                      className="w-[38px] h-[38px] inline-flex items-center justify-center rounded-lg bg-[#881337] hover:bg-[#9F1239] text-white shrink-0 cursor-pointer transition-colors"
                                    >
                                      <Video className="w-4 h-4" aria-hidden="true" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
