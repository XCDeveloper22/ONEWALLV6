import type { User } from '@supabase/supabase-js';
import {
  BadgeCheck,
  BarChart3,
  BookOpen,
  Bookmark,
  CalendarDays,
  ChevronRight,
  ExternalLink,
  EyeOff,
  Gamepad2,
  Globe,
  GraduationCap,
  Info,
  Loader2,
  LogOut,
  MessageCircle,
  MessageSquarePlus,
  Moon,
  PackageSearch,
  Radio,
  Settings,
  ShieldCheck,
  Store,
  Sun,
  Users,
} from 'lucide-react';
import { DISCORD_SERVER_URL } from '../lib/identity';
import { type FeatureFlags, useThemeMode } from '../services/moderationService';
import { AndroidApkDownloadButton } from './AndroidApkDownloadButton';
import { DiscordIcon } from './DiscordIcon';
import { PWAInstallButton } from './PWAInstallButton';
import { UserBadges } from './RoleBadge';
import { UserAvatar } from './UserAvatar';

export type MobileMenuDestination =
  | 'feed'
  | 'groups'
  | 'events'
  | 'tutoring'
  | 'confessions'
  | 'polls'
  | 'online'
  | 'marketplace'
  | 'suggestions'
  | 'lost-found'
  | 'saved'
  | 'live'
  | 'ai'
  | 'games'
  | 'websites'
  | 'world-chat'
  | 'messages';

interface MobileMenuViewProps {
  user: User;
  displayName: string;
  avatarUrl: string | null;
  isOwner: boolean;
  isDeveloper?: boolean;
  isVerified: boolean;
  onlineCount: number;
  savedCount: number;
  unreadMessagesCount: number;
  isSigningOut: boolean;
  featureFlags?: FeatureFlags;
  onOpenProfile: (userId: string) => void;
  onNavigate: (destination: MobileMenuDestination) => void;
  onOpenSettings: () => void;
  onOpenVerifyModal: () => void;
  onOpenAdminModal: () => void;
  onOpenAiAssistant?: () => void;
  onOpenAbout?: () => void;
  onSignOut: () => void;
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

export function MobileMenuView({
  user,
  displayName,
  avatarUrl,
  isOwner,
  isDeveloper = false,
  isVerified,
  onlineCount,
  savedCount,
  unreadMessagesCount,
  isSigningOut,
  featureFlags,
  onOpenProfile,
  onNavigate,
  onOpenSettings,
  onOpenVerifyModal,
  onOpenAdminModal,
  onOpenAiAssistant,
  onOpenAbout,
  onSignOut,
}: MobileMenuViewProps) {
  const [theme, , toggleTheme] = useThemeMode();

  const isFeatureEnabled = (id: MobileMenuDestination): boolean => {
    if (!featureFlags) return true;
    switch (id) {
      case 'live':
        return featureFlags.live;
      case 'groups':
        return featureFlags.groups;
      case 'events':
        return featureFlags.events;
      case 'tutoring':
        return featureFlags.tutoring;
      case 'games':
        return featureFlags.games;
      case 'ai':
        return featureFlags.aiReviewer;
      case 'confessions':
        return featureFlags.confessions;
      case 'polls':
        return featureFlags.polls;
      case 'suggestions':
        return featureFlags.suggestions;
      case 'lost-found':
        return featureFlags.lostFound;
      case 'marketplace':
        return featureFlags.marketplace;
      case 'saved':
        return featureFlags.savedPosts;
      case 'online':
        return featureFlags.onlineDirectory;
      case 'websites':
        return featureFlags.websites !== false;
      default:
        return true;
    }
  };

  const shortcuts: {
    id: MobileMenuDestination;
    title: string;
    subtitle: string;
    icon: typeof Radio;
    iconBg: string;
    iconColor: string;
  }[] = [
    {
      id: 'websites',
      title: 'My Websites',
      subtitle: 'Deploy sites & custom domains',
      icon: Globe,
      iconBg: 'bg-rose-500/12 dark:bg-rose-400/15 border-rose-500/25 dark:border-rose-400/25',
      iconColor: 'text-[#881337] dark:text-rose-300',
    },
    {
      id: 'groups',
      title: 'Groups & Study Circles',
      subtitle: 'Topic feeds, shared reviewers & chat',
      icon: Users,
      iconBg: 'bg-rose-500/12 dark:bg-rose-400/15 border-rose-500/25 dark:border-rose-400/25',
      iconColor: 'text-[#881337] dark:text-rose-300',
    },
    {
      id: 'events',
      title: 'Events & Calendar',
      subtitle: 'Campus RSVPs & bell reminders',
      icon: CalendarDays,
      iconBg: 'bg-amber-500/12 dark:bg-amber-400/15 border-amber-500/25 dark:border-amber-400/25',
      iconColor: 'text-amber-700 dark:text-amber-300',
    },
    {
      id: 'tutoring',
      title: 'Tutoring & Notes',
      subtitle: 'Peer help, verified notes & ratings',
      icon: BookOpen,
      iconBg: 'bg-sky-500/12 dark:bg-sky-400/15 border-sky-500/25 dark:border-sky-400/25',
      iconColor: 'text-sky-700 dark:text-sky-300',
    },
    {
      id: 'ai',
      title: 'Ai Suite & Reviewer',
      subtitle: 'Notes, presentations, planner & review',
      icon: GraduationCap,
      iconBg: 'bg-emerald-500/12 dark:bg-emerald-400/15 border-emerald-500/25 dark:border-emerald-400/25',
      iconColor: 'text-emerald-700 dark:text-emerald-300',
    },
    {
      id: 'games',
      title: 'Mini Games',
      subtitle: 'Multiplayer Tetris & Stickman Run',
      icon: Gamepad2,
      iconBg: 'bg-rose-500/12 dark:bg-rose-400/15 border-rose-500/25 dark:border-rose-400/25',
      iconColor: 'text-[#881337] dark:text-rose-300',
    },
    {
      id: 'live',
      title: 'Livestream',
      subtitle: 'Phone, Desktop & OBS',
      icon: Radio,
      iconBg: 'bg-rose-500/12 dark:bg-rose-400/15 border-rose-500/25 dark:border-rose-400/25',
      iconColor: 'text-[#881337] dark:text-rose-300',
    },
    {
      id: 'confessions',
      title: 'Confessions',
      subtitle: 'Anonymous wall',
      icon: EyeOff,
      iconBg: 'bg-purple-500/12 dark:bg-purple-400/15 border-purple-500/25 dark:border-purple-400/25',
      iconColor: 'text-purple-700 dark:text-purple-300',
    },
    {
      id: 'polls',
      title: 'Polls & Votes',
      subtitle: 'Live surveys',
      icon: BarChart3,
      iconBg: 'bg-amber-500/12 dark:bg-amber-400/15 border-amber-500/25 dark:border-amber-400/25',
      iconColor: 'text-amber-700 dark:text-amber-300',
    },
    {
      id: 'world-chat',
      title: 'World Chat',
      subtitle: 'Public live room',
      icon: Globe,
      iconBg: 'bg-sky-500/12 dark:bg-sky-400/15 border-sky-500/25 dark:border-sky-400/25',
      iconColor: 'text-sky-700 dark:text-sky-300',
    },
    {
      id: 'suggestions',
      title: 'Suggestion Box',
      subtitle: 'Community ideas',
      icon: MessageSquarePlus,
      iconBg: 'bg-teal-500/12 dark:bg-teal-400/15 border-teal-500/25 dark:border-teal-400/25',
      iconColor: 'text-teal-700 dark:text-teal-300',
    },
    {
      id: 'lost-found',
      title: 'Lost & Found',
      subtitle: 'Item board',
      icon: PackageSearch,
      iconBg: 'bg-orange-500/12 dark:bg-orange-400/15 border-orange-500/25 dark:border-orange-400/25',
      iconColor: 'text-orange-700 dark:text-orange-300',
    },
    {
      id: 'saved',
      title: 'Saved Posts',
      subtitle: `${savedCount} saved`,
      icon: Bookmark,
      iconBg: 'bg-pink-500/12 dark:bg-pink-400/15 border-pink-500/25 dark:border-pink-400/25',
      iconColor: 'text-pink-700 dark:text-pink-300',
    },
    {
      id: 'messages',
      title: 'Messages',
      subtitle: unreadMessagesCount > 0 ? `${unreadMessagesCount} unread` : 'Private DMs',
      icon: MessageCircle,
      iconBg: 'bg-indigo-500/12 dark:bg-indigo-400/15 border-indigo-500/25 dark:border-indigo-400/25',
      iconColor: 'text-indigo-700 dark:text-indigo-300',
    },
    {
      id: 'marketplace',
      title: 'Marketplace',
      subtitle: 'Buy & sell',
      icon: Store,
      iconBg: 'bg-emerald-500/12 dark:bg-emerald-400/15 border-emerald-500/25 dark:border-emerald-400/25',
      iconColor: 'text-emerald-700 dark:text-emerald-300',
    },
    {
      id: 'online',
      title: 'Online',
      subtitle: `${onlineCount} online now`,
      icon: Users,
      iconBg: 'bg-emerald-500/12 dark:bg-emerald-400/15 border-emerald-500/25 dark:border-emerald-400/25',
      iconColor: 'text-emerald-700 dark:text-emerald-300',
    },
  ];

  const visibleShortcuts = shortcuts.filter((item) => isFeatureEnabled(item.id));

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-transparent text-[#1C1014] dark:text-zinc-100">
      <div className="max-w-2xl mx-auto px-3 sm:px-4 py-3.5 sm:py-4 space-y-3.5 sm:space-y-4 pb-8">
        {/* Top Title Row */}
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#1C1014] dark:text-zinc-100">
            Menu
          </h1>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="min-h-[44px] px-3.5 rounded-full glass-subtle text-[#1C1014] dark:text-zinc-100 hover:bg-white/90 dark:hover:bg-zinc-800/80 inline-flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-4 h-4 text-amber-400" aria-hidden="true" />
                  <span>Light</span>
                </>
              ) : (
                <>
                  <Moon className="w-4 h-4 text-[#881337]" aria-hidden="true" />
                  <span>Dark</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Open settings"
              className="min-h-[44px] min-w-[44px] rounded-full glass-subtle text-[#1C1014] dark:text-zinc-100 hover:bg-white/90 dark:hover:bg-zinc-800/80 flex items-center justify-center transition-colors cursor-pointer"
            >
              <Settings className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Profile Shortcut Card */}
        <button
          type="button"
          onClick={() => onOpenProfile(user.id)}
          className="w-full flex items-center justify-between gap-3 p-3.5 rounded-2xl glass-surface hover:bg-white/90 dark:hover:bg-zinc-900/85 active:scale-[0.99] transition-all text-left cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <UserAvatar
              src={avatarUrl}
              name={displayName}
              user={user}
              className="w-12 h-12 border border-black/10 dark:border-white/15 shrink-0"
              initialsClassName="text-sm"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[15px] font-bold text-[#1C1014] dark:text-zinc-100 break-words leading-snug text-left">
                  {displayName}
                </span>
                <UserBadges isOwner={isOwner} isDeveloper={isDeveloper} isVerified={isVerified} />
              </div>
              <p className="text-xs font-medium text-[#5C434B] dark:text-zinc-400 mt-0.5">
                See your profile
              </p>
            </div>
          </div>
          <ChevronRight className="w-5 h-5 text-[#6F545D] dark:text-zinc-400 shrink-0" aria-hidden="true" />
        </button>

        {/* All Shortcuts Grid */}
        <section aria-label="All ONEWALL shortcuts" className="space-y-2.5">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#5C434B] dark:text-zinc-400 px-0.5">
            All shortcuts
          </h2>
          <div className="grid grid-cols-1 min-[345px]:grid-cols-2 gap-2.5">
            {onOpenAiAssistant && (isOwner || featureFlags?.aiAssistant !== false) && (
              <button
                type="button"
                onClick={onOpenAiAssistant}
                className="min-[345px]:col-span-2 min-h-[68px] p-3.5 rounded-2xl bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] backdrop-blur-md border border-white/20 text-white shadow-md hover:brightness-105 active:scale-[0.99] transition-all text-left flex items-center justify-between gap-3 cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <span className="w-10 h-10 rounded-xl bg-white/95 shadow-xs ring-1 ring-white/50 flex items-center justify-center shrink-0">
                    <img
                      src="/onewallnewlogo.png?v=6"
                      alt=""
                      aria-hidden="true"
                      className="w-7 h-7 rounded-md object-contain"
                    />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-bold leading-tight break-words">
                      ONEWALL AI
                    </p>
                    <p className="text-[13px] text-white/90 leading-snug mt-0.5 break-words">
                      Ask anything, brainstorm, or share thoughts
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-white/85 shrink-0" aria-hidden="true" />
              </button>
            )}
            {visibleShortcuts.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className="min-h-[86px] p-3.5 rounded-2xl glass-surface hover:border-black/15 dark:hover:border-white/20 hover:bg-white/90 dark:hover:bg-zinc-900/85 active:scale-[0.98] transition-all text-left flex flex-col justify-between gap-2.5 cursor-pointer"
                >
                  <span
                    className={`w-9 h-9 rounded-xl backdrop-blur-md border ${item.iconBg} ${item.iconColor} flex items-center justify-center shrink-0`}
                  >
                    <Icon className="w-[18px] h-[18px]" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 w-full">
                    <p className="text-[15px] font-bold text-[#1C1014] dark:text-zinc-100 leading-tight break-words">
                      {item.title}
                    </p>
                    <p className="text-[13px] font-medium text-[#4A353C] dark:text-zinc-300 leading-snug mt-0.5 break-words tabular-nums">
                      {item.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Community & Settings Action Rows */}
        <section
          aria-label="Community and account settings"
          className="rounded-2xl glass-surface divide-y divide-black/[0.08] dark:divide-white/[0.10] overflow-hidden"
        >
          {isOwner && (
            <button
              type="button"
              onClick={onOpenAdminModal}
              className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-black/[0.03] dark:hover:bg-white/[0.05] transition-colors text-left cursor-pointer"
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-[#4C0519]/90 border border-[#881337]/40 text-[#F6DF8D] backdrop-blur-md flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-[#1C1014] dark:text-zinc-100 leading-snug">
                    Admin Control
                  </span>
                  <span className="block text-xs text-[#4A353C] dark:text-zinc-300 leading-snug mt-0.5">
                    Moderation, reports, users &amp; feature flags
                  </span>
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-[#6F545D] dark:text-zinc-400 shrink-0" aria-hidden="true" />
            </button>
          )}

          {!isVerified && !isOwner && featureFlags?.verificationRequests !== false && (
            <button
              type="button"
              onClick={onOpenVerifyModal}
              className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-black/[0.03] dark:hover:bg-white/[0.05] transition-colors text-left cursor-pointer"
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-sky-500/12 dark:bg-sky-400/15 border border-sky-500/25 text-sky-600 dark:text-sky-300 backdrop-blur-md flex items-center justify-center shrink-0">
                  <BadgeCheck className="w-5 h-5 fill-sky-500 text-white" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-[#1C1014] dark:text-zinc-100 leading-snug">
                    Verify Account
                  </span>
                  <span className="block text-xs text-[#4A353C] dark:text-zinc-300 leading-snug mt-0.5">
                    Get your verified member checkmark
                  </span>
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-[#6F545D] dark:text-zinc-400 shrink-0" aria-hidden="true" />
            </button>
          )}

          {onOpenAbout && (
            <button
              type="button"
              onClick={onOpenAbout}
              className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-black/[0.03] dark:hover:bg-white/[0.05] transition-colors text-left cursor-pointer"
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-[#881337]/12 dark:bg-rose-500/16 border border-[#881337]/25 dark:border-rose-400/25 text-[#881337] dark:text-rose-300 backdrop-blur-md flex items-center justify-center shrink-0">
                  <Info className="w-4 h-4" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-[#1C1014] dark:text-zinc-100 leading-snug">
                    About OneWall
                  </span>
                  <span className="block text-xs text-[#4A353C] dark:text-zinc-300 leading-snug mt-0.5">
                    Our story, mission, creator &amp; values
                  </span>
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-[#6F545D] dark:text-zinc-400 shrink-0" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-black/[0.03] dark:hover:bg-white/[0.05] transition-colors text-left cursor-pointer"
          >
            <span className="flex items-center gap-3 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-rose-500/12 dark:bg-rose-400/15 border border-rose-500/25 text-[#881337] dark:text-rose-300 backdrop-blur-md flex items-center justify-center shrink-0">
                <Settings className="w-4 h-4" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-[#1C1014] dark:text-zinc-100 leading-snug">
                  Settings &amp; Privacy
                </span>
                <span className="block text-xs text-[#4A353C] dark:text-zinc-300 leading-snug mt-0.5">
                  Theme, blocked accounts &amp; security
                </span>
              </span>
            </span>
            <ChevronRight className="w-4 h-4 text-[#6F545D] dark:text-zinc-400 shrink-0" aria-hidden="true" />
          </button>

          <a
            href={DISCORD_SERVER_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 hover:bg-black/[0.03] dark:hover:bg-white/[0.05] transition-colors text-left cursor-pointer"
          >
            <span className="flex items-center gap-3 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-[#5865F2]/12 dark:bg-[#5865F2]/20 border border-[#5865F2]/25 text-[#5865F2] dark:text-indigo-300 backdrop-blur-md flex items-center justify-center shrink-0">
                <DiscordIcon className="w-4 h-4" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-[#1C1014] dark:text-zinc-100 leading-snug">
                  Join Discord Server
                </span>
                <span className="block text-xs text-[#4A353C] dark:text-zinc-300 leading-snug mt-0.5">
                  ONEWALL community voice &amp; chat
                </span>
              </span>
            </span>
            <ExternalLink className="w-4 h-4 text-[#6F545D] dark:text-zinc-400 shrink-0" aria-hidden="true" />
          </a>
        </section>

        <PWAInstallButton variant="drawer" />
        <AndroidApkDownloadButton variant="drawer" />

        {/* Full-Width Log Out Button */}
        <button
          type="button"
          onClick={onSignOut}
          disabled={isSigningOut}
          className="w-full min-h-[48px] px-4 py-3 rounded-2xl glass-subtle hover:bg-rose-500/12 dark:hover:bg-rose-500/15 border border-black/[0.08] dark:border-white/[0.10] text-[#881337] dark:text-rose-300 text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
        >
          {isSigningOut ? (
            <Loader2 className="w-4 h-4 animate-spin text-[#881337] dark:text-rose-300" aria-hidden="true" />
          ) : (
            <LogOut className="w-4 h-4 text-[#881337] dark:text-rose-300" aria-hidden="true" />
          )}
          <span>{isSigningOut ? 'Logging out...' : 'Log Out'}</span>
        </button>
      </div>
    </div>
  );
}
