import type { User } from '@supabase/supabase-js';
import {
  AlertCircle,
  BadgeCheck,
  Ban,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Info,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  MessageCircle,
  Moon,
  PlayCircle,
  RefreshCw,
  Settings,
  Shield,
  Sun,
  Unlink,
  UserIcon,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import {
  DISCORD_SERVER_URL,
  sanitizeWebsiteAvatarUrl,
} from '../lib/identity';
import {
  useThemeMode,
  useUserSafety,
} from '../services/moderationService';
import { isSafeSpotifyUrl, SPOTIFY_SETUP_SQL } from '../services/spotifyService';
import { supabase } from '../supabaseClient';
import type { SpotifySelfStatus, SpotifyVisibilitySettings } from '../types/spotify';
import { AndroidApkDownloadButton } from './AndroidApkDownloadButton';
import { DiscordIcon } from './DiscordIcon';
import { type LegalAndAboutTab, LegalPagesModal } from './LegalPagesModal';
import type { ResolvedMemberProfile } from './ProfileView';
import { PWAInstallButton } from './PWAInstallButton';
import { UserBadges } from './RoleBadge';
import { SpotifyEqualizer, SpotifyIcon } from './SpotifyIcon';
import { useToast } from './ToastProvider';

interface SettingsModalProps {
  isOpen: boolean;
  user: User;
  displayName: string;
  avatarUrl: string | null;
  isOwner: boolean;
  isDeveloper?: boolean;
  isVerified: boolean;
  soundMuted: boolean;
  isSigningOut: boolean;
  membersMap?: Record<string, ResolvedMemberProfile>;
  spotifyStatus?: SpotifySelfStatus | null;
  isSpotifyLoading?: boolean;
  isSpotifyBusy?: boolean;
  spotifyError?: string | null;
  onConnectSpotify?: () => Promise<{ ok: boolean; error?: string }>;
  onDisconnectSpotify?: () => Promise<SpotifySelfStatus | null>;
  onRefreshSpotify?: (force?: boolean) => Promise<SpotifySelfStatus | null>;
  onUpdateSpotifySettings?: (
    patch: Partial<SpotifyVisibilitySettings>,
  ) => Promise<SpotifySelfStatus | null>;
  onToggleSound: () => void;
  onOpenProfile: () => void;
  onOpenVerifyModal: () => void;
  onSignOut: () => void;
  onClose: () => void;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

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

export function SettingsModal({
  isOpen,
  user,
  displayName,
  avatarUrl,
  isOwner,
  isDeveloper = false,
  isVerified,
  soundMuted,
  isSigningOut,
  membersMap,
  spotifyStatus = null,
  isSpotifyLoading = false,
  isSpotifyBusy = false,
  spotifyError = null,
  onConnectSpotify,
  onDisconnectSpotify,
  onRefreshSpotify,
  onUpdateSpotifySettings,
  onToggleSound,
  onOpenProfile,
  onOpenVerifyModal,
  onSignOut,
  onClose,
}: SettingsModalProps) {
  const { showToast } = useToast();
  const [theme, setTheme] = useThemeMode();
  const { safety, toggleBlockUser, toggleMuteUser, updatePrivacy } = useUserSafety(user.id);

  const [isRefreshingSession, setIsRefreshingSession] = useState(false);
  const [isSigningOutGlobal, setIsSigningOutGlobal] = useState(false);
  const [legalModalTab, setLegalModalTab] = useState<LegalAndAboutTab | null>(null);
  const [spotifyActionError, setSpotifyActionError] = useState<string | null>(null);
  const [copiedSpotifySql, setCopiedSpotifySql] = useState(false);
  const [copiedSpotifyCallback, setCopiedSpotifyCallback] = useState(false);

  const spotifyCallbackUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/spotify/callback`
      : '/api/spotify/callback';

  const cleanAvatar = sanitizeWebsiteAvatarUrl(avatarUrl, user);
  const providerLabel =
    typeof user.app_metadata?.provider === 'string' && user.app_metadata.provider
      ? user.app_metadata.provider.toUpperCase()
      : 'GOOGLE';

  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      wasOpenRef.current = true;
      if ((!spotifyStatus || spotifyError) && onRefreshSpotify) {
        void onRefreshSpotify(false);
      }
    } else if (!isOpen) {
      wasOpenRef.current = false;
    }
  }, [isOpen, spotifyStatus, spotifyError, onRefreshSpotify]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (legalModalTab) {
          setLegalModalTab(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, legalModalTab, onClose]);

  useEffect(() => {
    if (!isOpen) {
      setLegalModalTab(null);
      setSpotifyActionError(null);
      setCopiedSpotifySql(false);
    } else {
      void onRefreshSpotify?.(false);
    }
  }, [isOpen, onRefreshSpotify]);

  async function handleSpotifyConnectClick() {
    if (!onConnectSpotify || isSpotifyBusy) return;
    setSpotifyActionError(null);
    const result = await onConnectSpotify();
    if (result.ok) {
      showToast({
        type: 'success',
        title: 'Spotify connected',
        message: 'Your listening activity can now sync with ONEWALL.',
      });
    } else if (result.error) {
      setSpotifyActionError(result.error);
      showToast({
        type: 'error',
        title: 'Spotify connection incomplete',
        message: result.error,
      });
    }
  }

  async function handleSpotifyDisconnectClick() {
    if (!onDisconnectSpotify || isSpotifyBusy) return;
    setSpotifyActionError(null);
    try {
      await onDisconnectSpotify();
      showToast({
        type: 'info',
        title: 'Spotify disconnected',
        message: 'Your Spotify session has been removed from ONEWALL.',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to disconnect Spotify.';
      setSpotifyActionError(msg);
      showToast({ type: 'error', title: 'Disconnect failed', message: msg });
    }
  }

  async function handleSpotifyToggle(
    key: keyof SpotifyVisibilitySettings,
    label: string,
    nextValue: boolean,
  ) {
    if (!onUpdateSpotifySettings || isSpotifyBusy) return;
    setSpotifyActionError(null);
    try {
      await onUpdateSpotifySettings({ [key]: nextValue });
      showToast({
        type: 'info',
        title: `${label} ${nextValue ? 'enabled' : 'disabled'}`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save Spotify preference.';
      setSpotifyActionError(msg);
      showToast({ type: 'error', title: 'Update failed', message: msg });
    }
  }

  async function handleCopySpotifySql() {
    try {
      await navigator.clipboard.writeText(SPOTIFY_SETUP_SQL);
      setCopiedSpotifySql(true);
      showToast({
        type: 'success',
        title: 'Copied Spotify SQL',
        message: 'Paste into Supabase Dashboard -> SQL Editor and run once.',
      });
      window.setTimeout(() => setCopiedSpotifySql(false), 2500);
    } catch {
      showToast({
        type: 'error',
        title: 'Clipboard blocked',
        message: 'Open supabase_spotify.sql in your project files to copy the SQL.',
      });
    }
  }

  async function handleCopySpotifyCallback() {
    try {
      await navigator.clipboard.writeText(spotifyCallbackUrl);
      setCopiedSpotifyCallback(true);
      showToast({
        type: 'success',
        title: 'Copied Redirect URI',
        message: 'Add this URL under Redirect URIs in your Spotify Developer Dashboard.',
      });
      window.setTimeout(() => setCopiedSpotifyCallback(false), 2500);
    } catch {
      showToast({
        type: 'error',
        title: 'Clipboard blocked',
        message: spotifyCallbackUrl,
      });
    }
  }

  async function handleRefreshSession() {
    if (isRefreshingSession) return;
    setIsRefreshingSession(true);
    try {
      const { error } = await supabase.auth.refreshSession();
      if (error) throw error;
      showToast({
        type: 'success',
        title: 'Session refreshed',
        message: 'Your ONEWALL authentication token is up to date.',
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Refresh failed',
        message: err instanceof Error ? err.message : 'Unable to refresh session.',
      });
    } finally {
      setIsRefreshingSession(false);
    }
  }

  async function handleSignOutEverywhere() {
    if (isSigningOutGlobal) return;
    setIsSigningOutGlobal(true);
    try {
      await supabase.auth.signOut({ scope: 'global' });
      onClose();
      showToast({
        type: 'info',
        title: 'Signed out everywhere',
        message: 'All active ONEWALL sessions have been revoked.',
      });
    } catch {
      onClose();
      onSignOut();
    } finally {
      setIsSigningOutGlobal(false);
    }
  }

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <motion.div
            key="settings-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-modal-title"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg max-h-[90vh] flex flex-col glass-modal rounded-3xl overflow-hidden text-[#1C1014] dark:text-zinc-100"
            >
              {/* Header */}
              <div className="shrink-0 px-5 py-4 bg-gradient-to-r from-[#4C0519]/95 via-[#7B1113]/95 to-[#9F1239]/95 backdrop-blur-md text-white flex items-center justify-between gap-3 border-b border-white/15">
                <div className="flex items-center gap-2.5">
                  <Settings className="w-5 h-5 text-white/95" aria-hidden="true" />
                  <h2 id="settings-modal-title" className="font-serif text-lg font-semibold">
                    Settings &amp; Privacy
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close settings"
                  className="w-9 h-9 rounded-lg hover:bg-white/15 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
                {/* Account Card */}
                <section className="p-4 glass-surface rounded-2xl space-y-3">
                  <span className="block text-xs font-mono font-semibold uppercase tracking-wider text-[#6B5058] dark:text-zinc-400">
                    Account Profile
                  </span>
                  <div className="flex items-center gap-3">
                    {cleanAvatar ? (
                      <img
                        src={cleanAvatar}
                        alt={displayName}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-full object-cover border border-[#DEC7CE] dark:border-zinc-700 shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-full bg-gradient-to-br from-[#580B1F] to-[#9F1239] text-white text-sm font-bold flex items-center justify-center shrink-0">
                        {getInitials(displayName)}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="text-sm font-bold break-words leading-snug">{displayName}</p>
                        <UserBadges
                          isOwner={isOwner}
                          isDeveloper={isDeveloper}
                          isVerified={isVerified}
                          compact
                        />
                      </div>
                      <p className="text-xs text-[#6B5058] dark:text-zinc-400 break-words leading-snug mt-0.5">
                        {isOwner ? 'ONEWALL Official Account' : isDeveloper ? 'ONEWALL Developer Account' : 'Signed in'}
                      </p>
                    </div>
                  </div>

                  <div className="pt-1 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenProfile();
                      }}
                      className="flex-1 min-w-[120px] inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-semibold text-[#4C0519] dark:text-rose-200 glass-subtle hover:bg-white/80 dark:hover:bg-white/10 rounded-xl transition-colors cursor-pointer"
                    >
                      <UserIcon className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>My Profile</span>
                    </button>

                    {!isVerified && !isOwner && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenVerifyModal();
                        }}
                        className="flex-1 min-w-[120px] inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-semibold text-sky-700 dark:text-sky-300 bg-sky-500/10 dark:bg-sky-400/15 hover:bg-sky-500/20 backdrop-blur-md border border-sky-500/25 dark:border-sky-400/25 rounded-xl transition-colors cursor-pointer"
                      >
                        <BadgeCheck
                          className="w-4 h-4 fill-sky-500 text-white"
                          aria-hidden="true"
                        />
                        <span>Get Verified</span>
                      </button>
                    )}
                  </div>
                </section>

                {/* Appearance & App Preferences */}
                <section className="p-4 glass-surface rounded-2xl space-y-3.5">
                  <span className="block text-xs font-mono font-semibold uppercase tracking-wider text-[#6B5058] dark:text-zinc-400">
                    Appearance &amp; Preferences
                  </span>

                  {/* Light / Dark Mode Switcher */}
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-9 h-9 rounded-xl glass-subtle border border-black/[0.07] dark:border-white/[0.10] text-[#881337] dark:text-rose-300 flex items-center justify-center shrink-0">
                        {theme === 'dark' ? (
                          <Moon className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Sun className="w-4 h-4" aria-hidden="true" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold leading-snug">Theme Mode</p>
                        <p className="text-xs sm:text-[13px] text-[#4A353C] dark:text-zinc-300 leading-relaxed">
                          {theme === 'dark' ? 'Dark obsidian glass active' : 'Light campus mode active'}
                        </p>
                      </div>
                    </div>
                    <div className="inline-flex items-center p-1 rounded-xl glass-subtle shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setTheme('light');
                          showToast({ type: 'info', title: 'Light theme enabled' });
                        }}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                          theme === 'light'
                            ? 'bg-[#881337] text-white shadow-xs'
                            : 'text-[#5C434B] dark:text-zinc-300'
                        }`}
                      >
                        <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Light</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTheme('dark');
                          showToast({ type: 'info', title: 'Dark theme enabled' });
                        }}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                          theme === 'dark'
                            ? 'bg-zinc-950/90 text-white shadow-xs border border-white/15'
                            : 'text-[#5C434B] dark:text-zinc-300'
                        }`}
                      >
                        <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Dark</span>
                      </button>
                    </div>
                  </div>

                  {/* Sound Chime Toggle */}
                  <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-black/[0.08] dark:border-white/[0.10]">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-9 h-9 rounded-xl glass-subtle border border-black/[0.07] dark:border-white/[0.10] text-[#881337] dark:text-rose-300 flex items-center justify-center shrink-0">
                        {soundMuted ? (
                          <VolumeX className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Volume2 className="w-4 h-4" aria-hidden="true" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold leading-snug">Notification Chime</p>
                        <p className="text-xs sm:text-[13px] text-[#4A353C] dark:text-zinc-300 leading-relaxed">
                          {soundMuted ? 'Muted' : 'Sound alert on incoming DM & calls'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onToggleSound}
                      className={`px-3.5 py-1.5 min-h-[36px] text-xs font-semibold rounded-xl border transition-colors cursor-pointer shrink-0 ${
                        soundMuted
                          ? 'glass-subtle text-[#4A353C] dark:text-zinc-300 hover:bg-white/80 dark:hover:bg-white/10'
                          : 'bg-[#881337] border-[#881337] text-white hover:bg-[#6D102A]'
                      }`}
                    >
                      {soundMuted ? 'Turn On' : 'Active'}
                    </button>
                  </div>

                  {/* Media Autoplay Preference */}
                  <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-black/[0.08] dark:border-white/[0.10]">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-9 h-9 rounded-xl glass-subtle border border-black/[0.07] dark:border-white/[0.10] text-[#881337] dark:text-rose-300 flex items-center justify-center shrink-0">
                        <PlayCircle className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold leading-snug">Autoplay Media &amp; Videos</p>
                        <p className="text-xs sm:text-[13px] text-[#4A353C] dark:text-zinc-300 leading-relaxed">
                          Automatically play attached feed videos
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const nextVal = !safety.privacy.autoplayMedia;
                        updatePrivacy({ autoplayMedia: nextVal });
                        showToast({
                          type: 'info',
                          title: nextVal ? 'Autoplay enabled' : 'Autoplay paused',
                        });
                      }}
                      className={`px-3.5 py-1.5 min-h-[36px] text-xs font-semibold rounded-xl border transition-colors cursor-pointer shrink-0 ${
                        safety.privacy.autoplayMedia
                          ? 'bg-[#881337] border-[#881337] text-white'
                          : 'glass-subtle text-[#4A353C] dark:text-zinc-300 hover:bg-white/80 dark:hover:bg-white/10'
                      }`}
                    >
                      {safety.privacy.autoplayMedia ? 'Enabled' : 'Paused'}
                    </button>
                  </div>

                  <PWAInstallButton variant="settings" />
                  <AndroidApkDownloadButton variant="settings" />
                </section>

                {/* Privacy & Student Safety Settings */}
                <section className="p-4 glass-surface rounded-2xl space-y-3.5">
                  <div className="flex items-center gap-2">
                    <Lock className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                    <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[#6B5058] dark:text-zinc-400">
                      Privacy &amp; Safety
                    </span>
                  </div>

                  {/* Profile Visibility */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <span className="w-9 h-9 rounded-xl glass-subtle border border-black/[0.07] dark:border-white/[0.10] text-[#881337] dark:text-rose-300 flex items-center justify-center shrink-0">
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold leading-snug">Profile Visibility</p>
                        <p className="text-xs sm:text-[13px] text-[#4A353C] dark:text-zinc-300 leading-relaxed">
                          Who can discover and view your campus profile
                        </p>
                      </div>
                    </div>
                    <div className="inline-flex items-center p-1 rounded-xl glass-subtle shrink-0">
                      {(
                        [
                          { id: 'everyone', label: 'Everyone' },
                          { id: 'friends', label: 'Friends' },
                          { id: 'private', label: 'Private' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            updatePrivacy({ profileVisibility: opt.id });
                            showToast({
                              type: 'success',
                              title: `Profile visibility: ${opt.label}`,
                            });
                          }}
                          className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                            safety.privacy.profileVisibility === opt.id
                              ? 'bg-[#881337] text-white shadow-xs'
                              : 'text-[#4A353C] dark:text-zinc-300'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Direct Message Permissions */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-black/[0.08] dark:border-white/[0.10]">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <span className="w-9 h-9 rounded-xl glass-subtle border border-black/[0.07] dark:border-white/[0.10] text-[#881337] dark:text-rose-300 flex items-center justify-center shrink-0">
                        <MessageCircle className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold leading-snug">Who can message you</p>
                        <p className="text-xs sm:text-[13px] text-[#4A353C] dark:text-zinc-300 leading-relaxed">
                          Filter direct message requests
                        </p>
                      </div>
                    </div>
                    <div className="inline-flex items-center p-1 rounded-xl glass-subtle shrink-0">
                      {(
                        [
                          { id: 'everyone', label: 'Everyone' },
                          { id: 'friends', label: 'Friends Only' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            updatePrivacy({ dmPermission: opt.id });
                            showToast({
                              type: 'success',
                              title: `DM permission: ${opt.label}`,
                            });
                          }}
                          className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                            safety.privacy.dmPermission === opt.id
                              ? 'bg-[#881337] text-white shadow-xs'
                              : 'text-[#4A353C] dark:text-zinc-300'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Anonymous by Default */}
                  <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-black/[0.08] dark:border-white/[0.10]">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-9 h-9 rounded-xl glass-subtle border border-black/[0.07] dark:border-white/[0.10] text-[#881337] dark:text-rose-300 flex items-center justify-center shrink-0">
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold leading-snug">Anonymous Mode Default</p>
                        <p className="text-xs sm:text-[13px] text-[#4A353C] dark:text-zinc-300 leading-relaxed">
                          Start new Feed posts &amp; comments anonymously
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const nextVal = !safety.privacy.anonymousByDefault;
                        updatePrivacy({ anonymousByDefault: nextVal });
                        showToast({
                          type: 'info',
                          title: nextVal
                            ? 'Anonymous mode default ON'
                            : 'Anonymous mode default OFF',
                        });
                      }}
                      className={`px-3.5 py-1.5 min-h-[36px] text-xs font-semibold rounded-xl border transition-colors cursor-pointer shrink-0 ${
                        safety.privacy.anonymousByDefault
                          ? 'bg-[#4C0519] border-[#4C0519] text-[#F6DF8D]'
                          : 'glass-subtle text-[#4A353C] dark:text-zinc-300 hover:bg-white/80 dark:hover:bg-white/10'
                      }`}
                    >
                      {safety.privacy.anonymousByDefault ? 'On' : 'Off'}
                    </button>
                  </div>
                </section>

                {/* Spotify Integration */}
                <section className="p-4 glass-surface rounded-2xl space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <SpotifyIcon className="w-4 h-4 text-[#1DB954] shrink-0" />
                      <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[#6B5058] dark:text-zinc-400">
                        Spotify Integration
                      </span>
                    </div>
                    {isSpotifyLoading && !spotifyStatus ? (
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md glass-subtle text-[#5C434B] dark:text-zinc-300 inline-flex items-center gap-1">
                        <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                        <span>Checking...</span>
                      </span>
                    ) : spotifyStatus ? (
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-md backdrop-blur-md ${
                          spotifyStatus.connectionStatus === 'connected'
                            ? 'bg-emerald-500/12 dark:bg-emerald-400/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25'
                            : spotifyStatus.connectionStatus === 'revoked' ||
                                spotifyStatus.connectionStatus === 'expired' ||
                                spotifyStatus.connectionStatus === 'error'
                              ? 'bg-amber-500/12 dark:bg-amber-400/15 text-amber-800 dark:text-amber-300 border border-amber-500/25'
                              : !spotifyStatus.tableReady || !spotifyStatus.configured
                                ? 'bg-amber-500/12 dark:bg-amber-400/15 text-amber-800 dark:text-amber-300 border border-amber-500/25'
                                : 'glass-subtle text-[#5C434B] dark:text-zinc-300'
                        }`}
                      >
                        {spotifyStatus.connectionStatus === 'connected'
                          ? 'Connected'
                          : spotifyStatus.connectionStatus === 'revoked' ||
                              spotifyStatus.connectionStatus === 'expired' ||
                              spotifyStatus.connectionStatus === 'error'
                            ? 'Reconnect Needed'
                            : !spotifyStatus.tableReady || !spotifyStatus.configured
                              ? 'Setup Needed'
                              : 'Not Connected'}
                      </span>
                    ) : (
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-red-500/12 dark:bg-red-400/15 text-red-700 dark:text-red-300 border border-red-500/25 backdrop-blur-md">
                        Unavailable
                      </span>
                    )}
                  </div>

                  {!spotifyStatus && !isSpotifyLoading && spotifyError && (
                    <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/70 text-xs text-red-800 dark:text-red-300 space-y-2">
                      <div className="flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                        <span className="leading-relaxed">{spotifyError}</span>
                      </div>
                      {onRefreshSpotify && (
                        <button
                          type="button"
                          onClick={() => void onRefreshSpotify(false)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 border border-red-300/60 dark:border-red-700/60 font-semibold text-red-700 dark:text-red-300 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Retry</span>
                        </button>
                      )}
                    </div>
                  )}

                  {spotifyStatus && !spotifyStatus.tableReady && (
                    <div className="p-3 rounded-xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 space-y-2 text-xs text-amber-950 dark:text-amber-200">
                      <div className="flex items-start gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" aria-hidden="true" />
                        <p className="leading-relaxed">
                          The <code className="font-mono font-semibold">spotify_connections</code> table is not created in Supabase yet. Run <code className="font-mono">supabase_spotify.sql</code> in Supabase SQL Editor first.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopySpotifySql()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 border border-amber-300/60 dark:border-amber-700/60 font-semibold text-amber-900 dark:text-amber-200 cursor-pointer"
                        >
                          {copiedSpotifySql ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>{copiedSpotifySql ? 'Copied SQL' : 'Copy Setup SQL'}</span>
                        </button>
                        {onRefreshSpotify && (
                          <button
                            type="button"
                            onClick={() => void onRefreshSpotify(false)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 border border-amber-300/60 dark:border-amber-700/60 font-semibold text-amber-900 dark:text-amber-200 cursor-pointer"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${isSpotifyLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
                            <span>Check Again</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {spotifyStatus && !spotifyStatus.configured && (
                    <div className="p-3 rounded-xl glass-subtle text-xs text-[#5C434B] dark:text-zinc-300 space-y-2.5">
                      <div className="space-y-1">
                        <p className="font-semibold text-[#1C1014] dark:text-zinc-100">
                          Spotify server secrets needed
                        </p>
                        <p className="leading-relaxed break-words">
                          Add <code className="font-mono">{spotifyStatus.missingSetup.join(', ') || 'SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, SUPABASE_SERVICE_ROLE_KEY'}</code> in AI Studio Secrets (then restart/refresh the app) or deploy the <code className="font-mono">spotify-activity</code> Supabase Edge Function with those secrets.
                        </p>
                      </div>

                      <div className="p-2 rounded-lg glass-input flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="block text-[10px] font-mono uppercase tracking-wider text-[#6B5058] dark:text-zinc-400">
                            Spotify Redirect URI
                          </span>
                          <code className="block text-[11px] font-mono text-[#1C1014] dark:text-zinc-200 truncate">
                            {spotifyCallbackUrl}
                          </code>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCopySpotifyCallback()}
                          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg glass-subtle hover:bg-white/80 dark:hover:bg-white/10 font-semibold text-[#4C0519] dark:text-zinc-200 cursor-pointer"
                        >
                          {copiedSpotifyCallback ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>{copiedSpotifyCallback ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>

                      {onRefreshSpotify && (
                        <button
                          type="button"
                          onClick={() => void onRefreshSpotify(false)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg glass-subtle hover:bg-white/80 dark:hover:bg-white/10 font-semibold text-[#4C0519] dark:text-zinc-200 cursor-pointer"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${isSpotifyLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
                          <span>Check Again</span>
                        </button>
                      )}
                    </div>
                  )}

                  {(spotifyActionError || spotifyStatus?.lastError) && (
                    <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/70 text-xs text-red-800 dark:text-red-300 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <span className="break-words">{spotifyActionError || spotifyStatus?.lastError}</span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold break-words leading-snug">
                        {spotifyStatus?.connectionStatus === 'connected'
                          ? spotifyStatus.spotifyDisplayName ||
                            spotifyStatus.spotifyUserId ||
                            'Spotify Account Linked'
                          : 'Connect your Spotify account'}
                      </p>
                      <p className="text-xs text-[#6B5058] dark:text-zinc-400">
                        {spotifyStatus?.connectionStatus === 'connected'
                          ? 'Reads only currently playing track & playback state.'
                          : 'Show what you are playing on Profile, Online list, and Messenger.'}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {spotifyStatus?.connectionStatus === 'connected' ? (
                        <>
                          {onRefreshSpotify && (
                            <button
                              type="button"
                              onClick={() => void onRefreshSpotify(true)}
                              disabled={isSpotifyBusy}
                              title="Sync currently playing track"
                              aria-label="Sync currently playing track"
                              className="w-9 h-9 rounded-xl glass-subtle hover:bg-white/80 dark:hover:bg-white/10 text-[#4C0519] dark:text-zinc-200 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-55"
                            >
                              <RefreshCw
                                className={`w-4 h-4 ${isSpotifyBusy ? 'animate-spin' : ''}`}
                                aria-hidden="true"
                              />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleSpotifyDisconnectClick()}
                            disabled={isSpotifyBusy || !onDisconnectSpotify}
                            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-red-500/12 dark:bg-red-500/15 hover:bg-red-500/20 backdrop-blur-md border border-red-500/25 text-red-700 dark:text-red-300 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer disabled:opacity-55"
                          >
                            {isSpotifyBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <Unlink className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            <span>Disconnect Spotify</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            if (!spotifyStatus && onRefreshSpotify) {
                              void onRefreshSpotify(false);
                              return;
                            }
                            void handleSpotifyConnectClick();
                          }}
                          disabled={
                            isSpotifyBusy ||
                            (isSpotifyLoading && !spotifyStatus) ||
                            !onConnectSpotify ||
                            Boolean(spotifyStatus && (!spotifyStatus.configured || !spotifyStatus.tableReady))
                          }
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#1DB954] hover:bg-[#1AA34A] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed"
                        >
                          {isSpotifyBusy || (isSpotifyLoading && !spotifyStatus) ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <SpotifyIcon className="w-3.5 h-3.5 text-white shrink-0" />
                          )}
                          <span>
                            {!spotifyStatus && isSpotifyLoading
                              ? 'Checking...'
                              : !spotifyStatus
                                ? 'Retry Connection'
                                : spotifyStatus.connectionStatus === 'revoked' ||
                                    spotifyStatus.connectionStatus === 'expired' ||
                                    spotifyStatus.connectionStatus === 'error'
                                  ? 'Reconnect Spotify'
                                  : 'Connect Spotify'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>

                  {spotifyStatus?.connectionStatus === 'connected' && spotifyStatus.activity && (
                    <div className="p-2.5 rounded-xl bg-emerald-50/75 dark:bg-emerald-950/25 border border-emerald-200/80 dark:border-emerald-900/60 flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <SpotifyEqualizer />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-[#1C1014] dark:text-zinc-100 break-words leading-snug">
                            {spotifyStatus.activity.trackName}
                          </p>
                          <p className="text-[11px] text-[#5C434B] dark:text-zinc-400 break-words leading-snug">
                            {spotifyStatus.activity.artistName}
                          </p>
                        </div>
                      </div>
                      {isSafeSpotifyUrl(spotifyStatus.activity.trackUrl) && (
                        <a
                          href={spotifyStatus.activity.trackUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label="Open current track on Spotify"
                          className="p-1.5 rounded-lg text-emerald-700 dark:text-[#4ADE80] hover:bg-emerald-100 dark:hover:bg-emerald-900/40 shrink-0"
                        >
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  )}

                  {spotifyStatus && spotifyStatus.tableReady && (
                    <div className="space-y-2.5 pt-2.5 border-t border-black/[0.08] dark:border-white/[0.10]">
                      {(
                        [
                          {
                            key: 'showListeningActivity',
                            label: 'Show listening activity',
                            desc: 'Master switch to share what you are playing',
                            value: spotifyStatus.settings.showListeningActivity,
                            disabled: false,
                          },
                          {
                            key: 'displayOnProfile',
                            label: 'Display on profile',
                            desc: 'Show Spotify listening card on your ONEWALL profile',
                            value: spotifyStatus.settings.displayOnProfile,
                            disabled: !spotifyStatus.settings.showListeningActivity,
                          },
                          {
                            key: 'displayInOnlineList',
                            label: 'Display in online list',
                            desc: 'Show Spotify icon & track beside your name in Online',
                            value: spotifyStatus.settings.displayInOnlineList,
                            disabled: !spotifyStatus.settings.showListeningActivity,
                          },
                          {
                            key: 'displayInMessenger',
                            label: 'Display in Messenger',
                            desc: 'Show live track banner inside private conversations',
                            value: spotifyStatus.settings.displayInMessenger,
                            disabled: !spotifyStatus.settings.showListeningActivity,
                          },
                        ] as const
                      ).map((toggle) => (
                        <div
                          key={toggle.key}
                          className={`flex items-center justify-between gap-3 ${
                            toggle.disabled ? 'opacity-55' : ''
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold">{toggle.label}</p>
                            <p className="text-xs text-[#6B5058] dark:text-zinc-400">
                              {toggle.desc}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={isSpotifyBusy || toggle.disabled || !onUpdateSpotifySettings}
                            onClick={() =>
                              void handleSpotifyToggle(toggle.key, toggle.label, !toggle.value)
                            }
                            aria-pressed={toggle.value}
                              className={`px-3.5 py-1.5 min-h-[36px] text-xs font-semibold rounded-xl border transition-colors cursor-pointer shrink-0 disabled:cursor-not-allowed ${
                              toggle.value && !toggle.disabled
                                ? 'bg-[#1DB954] border-[#1DB954] text-white hover:bg-[#1AA34A]'
                                : 'glass-subtle text-[#5C434B] dark:text-zinc-300 hover:bg-white/80 dark:hover:bg-white/10'
                            }`}
                          >
                            {toggle.value ? 'On' : 'Off'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Blocked & Muted Accounts */}
                <section className="p-4 glass-surface rounded-2xl space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Ban className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                      <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[#6B5058] dark:text-zinc-400">
                        Blocked &amp; Muted ({safety.blockedUserIds.length + safety.mutedUserIds.length})
                      </span>
                    </div>
                  </div>

                  {safety.blockedUserIds.length === 0 && safety.mutedUserIds.length === 0 ? (
                    <p className="text-xs text-[#6B5058] dark:text-zinc-400">
                      You have not blocked or muted anyone. You can mute or block users from any post, chat message, or profile.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                      {safety.blockedUserIds.map((uid) => {
                        const m = membersMap?.[uid];
                        return (
                          <div
                            key={`blk-${uid}`}
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-red-500/10 dark:bg-red-500/15 backdrop-blur-md border border-red-500/20 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="font-semibold break-words leading-snug">
                                {m?.display_name || `Member ${uid.slice(0, 8)}`}
                              </p>
                              <p className="text-[11px] text-red-700 dark:text-red-400">Blocked</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                toggleBlockUser(uid);
                                showToast({
                                  type: 'info',
                                  title: `Unblocked ${m?.display_name || 'member'}`,
                                });
                              }}
                              className="px-2.5 py-1.5 rounded-lg glass-subtle border-red-500/25 font-semibold text-red-700 dark:text-red-300 whitespace-nowrap cursor-pointer shrink-0"
                            >
                              Unblock
                            </button>
                          </div>
                        );
                      })}
                      {safety.mutedUserIds.map((uid) => {
                        const m = membersMap?.[uid];
                        return (
                          <div
                            key={`mute-${uid}`}
                            className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl glass-subtle text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="font-semibold break-words leading-snug">
                                {m?.display_name || `Member ${uid.slice(0, 8)}`}
                              </p>
                              <p className="text-[11px] text-[#6B5058] dark:text-zinc-400">Muted</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                toggleMuteUser(uid);
                                showToast({
                                  type: 'info',
                                  title: `Unmuted ${m?.display_name || 'member'}`,
                                });
                              }}
                              className="px-2.5 py-1.5 rounded-lg glass-subtle hover:bg-white/80 dark:hover:bg-white/10 font-semibold text-[#4C0519] dark:text-zinc-200 whitespace-nowrap cursor-pointer shrink-0"
                            >
                              Unmute
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Account Session Management */}
                <section className="p-4 glass-surface rounded-2xl space-y-3">
                  <div className="flex items-center gap-2">
                    <KeyRound className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                    <span className="text-xs font-mono font-semibold uppercase tracking-wider text-[#6B5058] dark:text-zinc-400">
                      Session Management
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs text-[#6B5058] dark:text-zinc-400">
                    <span>Auth Provider: <strong className="text-[#1C1014] dark:text-zinc-100">{providerLabel}</strong></span>
                    <span className="font-mono tabular-nums">
                      {user.last_sign_in_at
                        ? `Active since ${new Date(user.last_sign_in_at).toLocaleDateString()}`
                        : 'Active session'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => void handleRefreshSession()}
                      disabled={isRefreshingSession}
                      className="min-h-[38px] px-3 rounded-xl glass-subtle hover:bg-white/80 dark:hover:bg-white/10 text-[#4C0519] dark:text-zinc-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {isRefreshingSession ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>Refresh Session</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSignOutEverywhere()}
                      disabled={isSigningOutGlobal}
                      className="min-h-[38px] px-3 rounded-xl bg-red-500/12 dark:bg-red-500/15 hover:bg-red-500/20 backdrop-blur-md border border-red-500/25 text-red-700 dark:text-red-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {isSigningOutGlobal ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>Sign Out Everywhere</span>
                    </button>
                  </div>
                </section>

                {/* About, Legal & Policy Links Section */}
                <section className="p-4 glass-surface rounded-2xl space-y-2.5">
                  <span className="block text-xs font-mono font-semibold uppercase tracking-wider text-[#6B5058] dark:text-zinc-400">
                    About &amp; Policies
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setLegalModalTab('about')}
                      className="col-span-2 min-h-[40px] px-3 rounded-xl bg-emerald-500/12 dark:bg-emerald-400/15 hover:bg-emerald-500/20 backdrop-blur-md text-emerald-800 dark:text-emerald-200 border border-emerald-500/25 text-xs font-bold flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span>About OneWall (Our Story, Mission &amp; Creator)</span>
                      <Info className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setLegalModalTab('terms')}
                      className="min-h-[40px] px-3 rounded-xl glass-subtle hover:bg-white/80 dark:hover:bg-white/10 text-[#4C0519] dark:text-zinc-100 text-xs font-bold flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span>Terms of Service</span>
                      <FileText className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setLegalModalTab('privacy')}
                      className="min-h-[40px] px-3 rounded-xl glass-subtle hover:bg-white/80 dark:hover:bg-white/10 text-[#4C0519] dark:text-zinc-100 text-xs font-bold flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span>Privacy Policy</span>
                      <Shield className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setLegalModalTab('guidelines')}
                      className="min-h-[40px] px-3 rounded-xl glass-subtle hover:bg-white/80 dark:hover:bg-white/10 text-[#4C0519] dark:text-zinc-100 text-xs font-bold flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span>Community Guidelines</span>
                      <FileText className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setLegalModalTab('cookies')}
                      className="min-h-[40px] px-3 rounded-xl glass-subtle hover:bg-white/80 dark:hover:bg-white/10 text-[#4C0519] dark:text-zinc-100 text-xs font-bold flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span>Cookie Policy</span>
                      <FileText className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                    </button>
                  </div>
                </section>

                {/* Community & Session */}
                <section className="flex flex-col gap-2 pt-1">
                  <a
                    href={DISCORD_SERVER_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] text-xs sm:text-sm font-semibold text-[#5865F2] hover:text-white bg-[#5865F2]/10 hover:bg-[#5865F2] backdrop-blur-md border border-[#5865F2]/25 rounded-xl transition-all"
                  >
                    <DiscordIcon className="w-4 h-4 shrink-0" />
                    <span>Join our Discord Server</span>
                    <ExternalLink className="w-3.5 h-3.5 opacity-80" aria-hidden="true" />
                  </a>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onSignOut();
                    }}
                    disabled={isSigningOut}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] text-xs sm:text-sm font-semibold text-red-700 dark:text-red-300 bg-red-500/12 dark:bg-red-500/15 hover:bg-red-500/20 backdrop-blur-md border border-red-500/25 rounded-xl transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {isSigningOut ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <LogOut className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>Sign Out</span>
                  </button>
                </section>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Legal & Policy Center Modal */}
      {legalModalTab && (
        <LegalPagesModal
          isOpen={Boolean(legalModalTab)}
          initialTab={legalModalTab}
          onClose={() => setLegalModalTab(null)}
        />
      )}
    </>
  );
}
