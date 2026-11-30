import {
  ExternalLink,
  Globe,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  fetchLinkPreview,
  getDomainFallback,
  type LinkPreviewData,
} from '../services/linkPreviewService';
import {
  type OnewallProfilePreviewResult,
  parseOnewallProfileUrl,
  resolveOnewallProfilePreview,
} from '../services/profilePreviewService';
import type { BannerTone } from '../types/social';
import type { ResolvedMemberProfile } from './ProfileView';
import { UserBadges } from './RoleBadge';

interface LinkPreviewCardProps {
  url: string;
  compact?: boolean;
  darkSurface?: boolean;
  membersMap?: Record<string, ResolvedMemberProfile>;
  onOpenProfile?: (userId: string) => void;
  onDismiss?: (url: string) => void;
}

const PROFILE_BANNER_ACCENTS: Record<BannerTone, string> = {
  maroon: 'from-[#4C0519] via-[#881337] to-[#9F1239]',
  rosewood: 'from-[#3B0A18] via-[#6D102A] to-[#BE123C]',
  obsidian: 'from-[#1C1014] via-[#4C0519] to-[#2D141B]',
  crimson: 'from-[#580B1F] via-[#9F1239] to-[#E11D48]',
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

function OnewallProfilePreviewCard({
  url,
  darkSurface = false,
  membersMap,
  onOpenProfile,
  onDismiss,
}: {
  url: string;
  darkSurface?: boolean;
  membersMap?: Record<string, ResolvedMemberProfile>;
  onOpenProfile?: (userId: string) => void;
  onDismiss?: (url: string) => void;
}) {
  const [result, setResult] = useState<OnewallProfilePreviewResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [avatarFailed, setAvatarFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setAvatarFailed(false);
    void resolveOnewallProfilePreview(url, membersMap).then((res) => {
      if (!active) return;
      setResult(res);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [url, membersMap]);

  if (loading) {
    return (
      <div
        className={`relative rounded-xl border p-3 flex items-center gap-3 animate-pulse min-w-[220px] max-w-full ${
          darkSurface
            ? 'bg-black/20 border-white/15'
            : 'bg-zinc-50 border-[#E7D5DA] dark:bg-zinc-900/80 dark:border-zinc-800'
        }`}
      >
        <div className="w-12 h-12 rounded-full bg-zinc-300/40 dark:bg-zinc-700/60 shrink-0" />
        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="h-3.5 w-28 rounded bg-zinc-300/50 dark:bg-zinc-700/60" />
          <div className="h-3 w-20 rounded bg-zinc-300/40 dark:bg-zinc-700/50" />
          <div className="h-2.5 w-3/4 rounded bg-zinc-300/40 dark:bg-zinc-700/50" />
        </div>
      </div>
    );
  }

  const profile = result?.status === 'found' ? result.profile : null;
  const domain = result?.domain || 'onewall.online';

  if (!profile) {
    const labelHandle = result?.identifier ? `@${result.identifier}` : 'OneWall Profile';
    return (
      <div
        className={`relative group rounded-xl border overflow-hidden transition-colors min-w-[210px] max-w-full ${
          darkSurface
            ? 'bg-black/25 border-white/15 hover:border-white/30 text-white'
            : 'bg-white border-[#E7D5DA] hover:border-[#DEC7CE] text-[#1C1014] dark:bg-zinc-900 dark:border-zinc-800 dark:hover:border-zinc-700 dark:text-zinc-100'
        }`}
      >
        {onDismiss && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onDismiss(url);
            }}
            aria-label="Remove profile preview"
            className="absolute top-2 right-2 z-10 w-6 h-6 rounded-full bg-black/55 hover:bg-black/80 text-white inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-3 p-3"
        >
          <div
            className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
              darkSurface
                ? 'bg-white/15 text-white/80'
                : 'bg-[#F7EFF2] dark:bg-zinc-800 text-[#881337] dark:text-rose-300'
            }`}
          >
            <UserIcon className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold truncate">{labelHandle}</p>
            <p
              className={`text-[11px] truncate ${
                darkSurface ? 'text-white/75' : 'text-[#5C434B] dark:text-zinc-400'
              }`}
            >
              Profile unavailable
            </p>
            <p
              className={`text-[10px] font-semibold uppercase tracking-wide mt-0.5 ${
                darkSurface ? 'text-white/60' : 'text-[#7A626A] dark:text-zinc-500'
              }`}
            >
              {domain}
            </p>
          </div>
        </a>
      </div>
    );
  }

  const bannerGradient = PROFILE_BANNER_ACCENTS[profile.banner_tone] || PROFILE_BANNER_ACCENTS.maroon;
  const showAvatarImg = Boolean(profile.avatar_url) && !avatarFailed;

  return (
    <div
      className={`relative group rounded-2xl border overflow-hidden transition-all min-w-[230px] max-w-full ${
        darkSurface
          ? 'bg-black/25 border-white/20 hover:border-white/35 text-white shadow-xs'
          : 'bg-white border-[#E7D5DA] hover:border-[#881337]/40 text-[#1C1014] dark:bg-zinc-900 dark:border-zinc-800 dark:hover:border-rose-500/40 dark:text-zinc-100 shadow-xs'
      }`}
    >
      {onDismiss && (
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onDismiss(url);
          }}
          aria-label="Remove profile preview"
          title="Remove preview"
          className="absolute top-2 right-2 z-10 w-6 h-6 rounded-full bg-black/60 hover:bg-black/85 text-white inline-flex items-center justify-center shadow-sm cursor-pointer"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}

      <a
        href={url}
        target={onOpenProfile ? undefined : '_blank'}
        rel={onOpenProfile ? undefined : 'noopener noreferrer'}
        onClick={(e) => {
          if (onOpenProfile && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
            e.preventDefault();
            e.stopPropagation();
            onOpenProfile(profile.user_id);
          }
        }}
        className="block cursor-pointer text-left"
      >
        {/* Subtle OneWall Profile Banner Accent */}
        <div className={`h-8 w-full bg-gradient-to-r ${bannerGradient} relative overflow-hidden`}>
          {profile.cover_url && (
            <img
              src={profile.cover_url}
              alt=""
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover opacity-65"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/25 to-transparent" />
        </div>

        <div className="px-3 pb-3 -mt-5 relative">
          <div className="flex items-end gap-2.5">
            {showAvatarImg ? (
              <img
                src={profile.avatar_url}
                alt={profile.display_name}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className={`w-12 h-12 rounded-full object-cover shrink-0 ring-2 shadow-sm ${
                  darkSurface
                    ? 'ring-[#4C0519] bg-zinc-900'
                    : 'ring-white dark:ring-zinc-900 bg-white dark:bg-zinc-900'
                }`}
              />
            ) : (
              <div
                className={`w-12 h-12 rounded-full bg-gradient-to-br from-[#580B1F] to-[#9F1239] text-white text-sm font-bold flex items-center justify-center shrink-0 ring-2 shadow-sm ${
                  darkSurface ? 'ring-[#4C0519]' : 'ring-white dark:ring-zinc-900'
                }`}
              >
                {getInitials(profile.display_name)}
              </div>
            )}

            <div className="min-w-0 flex-1 pt-5">
              <div className="flex items-center gap-1 min-w-0">
                <span className="text-[14px] font-bold leading-tight truncate">
                  {profile.display_name}
                </span>
                <UserBadges
                  isOwner={profile.is_owner}
                  isDeveloper={Boolean(profile.is_developer)}
                  isVerified={profile.is_verified}
                  compact
                />
              </div>
              {profile.username && (
                <p
                  className={`text-xs truncate ${
                    darkSurface
                      ? 'text-white/80'
                      : 'text-[#5C434B] dark:text-zinc-400'
                  }`}
                >
                  @{profile.username}
                </p>
              )}
            </div>
          </div>

          {profile.bio && (
            <p
              className={`mt-2 text-xs leading-relaxed line-clamp-2 ${
                darkSurface
                  ? 'text-white/85'
                  : 'text-[#5C434B] dark:text-zinc-300'
              }`}
            >
              {profile.bio}
            </p>
          )}

          <div
            className={`mt-2.5 pt-2 border-t flex items-center justify-between gap-2 text-[11px] ${
              darkSurface
                ? 'border-white/15 text-white/75'
                : 'border-[#F0E2E7] dark:border-zinc-800 text-[#65676B] dark:text-zinc-400'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 font-semibold tracking-wide uppercase truncate">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  darkSurface ? 'bg-rose-300' : 'bg-[#881337] dark:bg-rose-400'
                }`}
              />
              <span className="truncate">{domain}</span>
            </span>
            <span
              className={`inline-flex items-center gap-1 font-semibold shrink-0 ${
                darkSurface
                  ? 'text-white'
                  : 'text-[#881337] dark:text-rose-300'
              }`}
            >
              <span>View Profile</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </span>
          </div>
        </div>
      </a>
    </div>
  );
}

export function LinkPreviewCard({
  url,
  compact = false,
  darkSurface = false,
  membersMap,
  onOpenProfile,
  onDismiss,
}: LinkPreviewCardProps) {
  const parsedProfile = useMemo(() => parseOnewallProfileUrl(url), [url]);

  if (parsedProfile) {
    return (
      <OnewallProfilePreviewCard
        url={parsedProfile.url}
        darkSurface={darkSurface}
        membersMap={membersMap}
        onOpenProfile={onOpenProfile}
        onDismiss={onDismiss}
      />
    );
  }

  return (
    <StandardLinkPreviewCard
      url={url}
      compact={compact}
      darkSurface={darkSurface}
      onDismiss={onDismiss}
    />
  );
}

function StandardLinkPreviewCard({
  url,
  compact = false,
  darkSurface = false,
  onDismiss,
}: Omit<LinkPreviewCardProps, 'membersMap' | 'onOpenProfile'>) {
  const [data, setData] = useState<LinkPreviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setImgFailed(false);
    void fetchLinkPreview(url).then((res) => {
      if (!active) return;
      setData(res);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [url]);

  const domain = data?.domain || getDomainFallback(url);
  const hasRichContent = Boolean(data?.ok && (data.title || data.description || data.image));

  if (loading) {
    return (
      <div
        className={`relative rounded-xl border p-2.5 flex items-center gap-3 animate-pulse ${
          darkSurface
            ? 'bg-zinc-900/70 border-zinc-700/80'
            : 'bg-zinc-50 border-zinc-200 dark:bg-zinc-900/70 dark:border-zinc-800'
        }`}
      >
        <div className="w-12 h-12 rounded-lg bg-zinc-300/40 dark:bg-zinc-700/60 shrink-0" />
        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="h-3 w-24 rounded bg-zinc-300/50 dark:bg-zinc-700/60" />
          <div className="h-3.5 w-3/4 rounded bg-zinc-300/50 dark:bg-zinc-700/60" />
        </div>
      </div>
    );
  }

  // Fallback when metadata cannot be retrieved: clean clickable link bar
  if (!hasRichContent) {
    return (
      <div
        className={`relative group flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs transition-colors ${
          darkSurface
            ? 'bg-white/10 border-white/15 text-zinc-100 hover:bg-white/15'
            : 'bg-[#F7EFF2]/75 border-[#E7D5DA] text-[#1C1014] hover:bg-[#F7EFF2] dark:bg-zinc-900 dark:border-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-800/90'
        }`}
      >
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-2 min-w-0 flex-1"
        >
          <Globe className="w-4 h-4 shrink-0 opacity-75" aria-hidden="true" />
          <span className="truncate font-medium underline underline-offset-2">{url}</span>
          <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-70" aria-hidden="true" />
        </a>
        {onDismiss && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onDismiss(url);
            }}
            aria-label="Remove link preview"
            className="w-6 h-6 rounded-full inline-flex items-center justify-center hover:bg-black/10 dark:hover:bg-white/15 shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      className={`relative group rounded-xl border overflow-hidden transition-colors ${
        darkSurface
          ? 'bg-black/25 border-white/15 hover:border-white/30 text-white'
          : 'bg-white border-[#E7D5DA] hover:border-[#DEC7CE] text-[#1C1014] dark:bg-zinc-900 dark:border-zinc-800 dark:hover:border-zinc-700 dark:text-zinc-100'
      }`}
    >
      {onDismiss && (
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onDismiss(url);
          }}
          aria-label="Remove link preview"
          title="Remove preview"
          className="absolute top-2 right-2 z-10 w-7 h-7 rounded-full bg-black/65 hover:bg-black/85 text-white inline-flex items-center justify-center shadow-sm cursor-pointer"
        >
          <X className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      )}

      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        className={`block ${compact ? 'flex items-stretch gap-0' : ''}`}
      >
        {data?.image && !imgFailed && (
          <div
            className={
              compact
                ? 'w-24 sm:w-28 shrink-0 bg-zinc-900/10 overflow-hidden'
                : 'w-full max-h-52 bg-zinc-900/10 overflow-hidden border-b border-inherit'
            }
          >
            <img
              src={data.image}
              alt={data.title || domain}
              referrerPolicy="no-referrer"
              loading="lazy"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          </div>
        )}

        <div className="p-3 min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-1.5 min-w-0">
            {data?.favicon && (
              <img
                src={data.favicon}
                alt=""
                referrerPolicy="no-referrer"
                className="w-3.5 h-3.5 rounded-xs shrink-0"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                }}
              />
            )}
            <span
              className={`text-[11px] font-semibold uppercase tracking-wide truncate ${
                darkSurface
                  ? 'text-white/75'
                  : 'text-[#65676B] dark:text-zinc-400'
              }`}
            >
              {domain}
            </span>
            <ExternalLink
              className={`w-3 h-3 shrink-0 ml-auto ${
                darkSurface ? 'text-white/65' : 'text-[#65676B] dark:text-zinc-400'
              }`}
              aria-hidden="true"
            />
          </div>

          {data?.title && (
            <p className="text-[13px] sm:text-sm font-bold leading-snug line-clamp-2">
              {data.title}
            </p>
          )}

          {data?.description && (
            <p
              className={`text-xs leading-relaxed line-clamp-2 ${
                darkSurface
                  ? 'text-white/80'
                  : 'text-[#5C434B] dark:text-zinc-400'
              }`}
            >
              {data.description}
            </p>
          )}
        </div>
      </a>
    </div>
  );
}
