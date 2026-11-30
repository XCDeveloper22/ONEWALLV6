import { AlertCircle, ExternalLink, Loader2, Music, Settings } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatSpotifyDuration, isSafeSpotifyUrl } from '../services/spotifyService';
import type {
  SpotifyPublicActivity,
  SpotifySelfStatus,
  SpotifyTrackActivity,
} from '../types/spotify';
import { SpotifyEqualizer, SpotifyIcon } from './SpotifyIcon';

function useLiveTrackProgress(track: SpotifyTrackActivity | null): number {
  const [progressMs, setProgressMs] = useState<number>(track?.progressMs ?? 0);

  useEffect(() => {
    if (!track) {
      setProgressMs(0);
      return;
    }
    const baseProgress = Math.max(0, track.progressMs || 0);
    const syncedAt = Date.now();
    setProgressMs(baseProgress);

    if (!track.isPlaying) return;
    const intervalId = window.setInterval(() => {
      const elapsed = Math.max(0, Date.now() - syncedAt);
      const next =
        track.durationMs > 0
          ? Math.min(track.durationMs, baseProgress + elapsed)
          : baseProgress + elapsed;
      setProgressMs(next);
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [
    track?.trackId,
    track?.progressMs,
    track?.durationMs,
    track?.isPlaying,
    track?.updatedAt,
  ]);

  return progressMs;
}

function AlbumArtwork({
  artworkUrl,
  alt,
  sizeClass,
  iconClass,
  roundedClass = 'rounded-xl',
}: {
  artworkUrl: string;
  alt: string;
  sizeClass: string;
  iconClass: string;
  roundedClass?: string;
}) {
  const [failed, setFailed] = useState(false);
  const safeSrc = isSafeSpotifyUrl(artworkUrl) ? artworkUrl : '';

  useEffect(() => {
    setFailed(false);
  }, [safeSrc]);

  if (safeSrc && !failed) {
    return (
      <img
        src={safeSrc}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${sizeClass} ${roundedClass} object-cover border border-black/10 dark:border-white/10 shrink-0 shadow-xs`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} ${roundedClass} bg-[#1DB954]/12 dark:bg-[#1DB954]/15 border border-[#1DB954]/25 flex items-center justify-center shrink-0 text-[#15803D] dark:text-[#1DB954]`}
      aria-hidden="true"
    >
      <Music className={iconClass} />
    </div>
  );
}

interface SpotifyProfileCardProps {
  isOwnProfile: boolean;
  targetName: string;
  selfStatus?: SpotifySelfStatus | null;
  publicActivity?: SpotifyPublicActivity | null;
  isConnecting?: boolean;
  onConnect?: () => void;
  onOpenSettings?: () => void;
}

export function SpotifyProfileCard({
  isOwnProfile,
  targetName,
  selfStatus,
  publicActivity,
  isConnecting = false,
  onConnect,
  onOpenSettings,
}: SpotifyProfileCardProps) {
  const activeTrack: SpotifyTrackActivity | null = isOwnProfile
    ? selfStatus?.connectionStatus === 'connected'
      ? selfStatus.activity
      : null
    : publicActivity?.isListening
      ? publicActivity.track
      : null;

  const liveProgressMs = useLiveTrackProgress(activeTrack);

  // Visitors only see Spotify activity when connected, sharing enabled, and actively playing
  if (!isOwnProfile) {
    if (!activeTrack) return null;
    const safeUrl = isSafeSpotifyUrl(activeTrack.trackUrl) ? activeTrack.trackUrl : '';
    const pct =
      activeTrack.durationMs > 0
        ? Math.min(100, Math.max(0, Math.round((liveProgressMs / activeTrack.durationMs) * 100)))
        : 0;

    return (
      <section
        aria-label={`${targetName} Spotify listening activity`}
        className="bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 rounded-xl p-4 sm:p-5 space-y-3 shadow-[0_1px_2px_rgba(28,16,20,0.05)]"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <SpotifyIcon className="w-4 h-4 text-[#1DB954] shrink-0" />
            <span className="text-xs font-mono font-bold uppercase tracking-wider text-emerald-700 dark:text-[#1DB954] truncate">
              {activeTrack.itemType === 'episode' ? 'Listening to Episode' : 'Listening on Spotify'}
            </span>
          </div>
          <SpotifyEqualizer />
        </div>

        <div className="flex items-center gap-3.5 min-w-0">
          <AlbumArtwork
            artworkUrl={activeTrack.artworkUrl}
            alt={activeTrack.albumName || activeTrack.trackName}
            sizeClass="w-16 h-16"
            iconClass="w-7 h-7"
          />
          <div className="min-w-0 flex-1">
            {safeUrl ? (
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[15px] font-bold text-[#1C1014] dark:text-zinc-100 hover:text-[#15803D] dark:hover:text-[#1DB954] hover:underline break-words leading-snug block"
              >
                {activeTrack.trackName}
              </a>
            ) : (
              <p className="text-[15px] font-bold text-[#1C1014] dark:text-zinc-100 break-words leading-snug">
                {activeTrack.trackName}
              </p>
            )}
            <p className="text-xs sm:text-[13px] font-medium text-[#5C434B] dark:text-zinc-300 break-words leading-snug mt-0.5">
              {activeTrack.artistName}
            </p>
            {activeTrack.albumName && (
              <p className="text-xs text-[#7A626A] dark:text-zinc-400 break-words leading-snug mt-0.5">
                on {activeTrack.albumName}
              </p>
            )}
          </div>
        </div>

        {activeTrack.durationMs > 0 && (
          <div className="space-y-1">
            <div className="h-1.5 w-full rounded-full bg-[#F3E8EB] dark:bg-zinc-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#1DB954] transition-[width] duration-700 ease-linear"
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono text-[#6B5058] dark:text-zinc-400 tabular-nums">
              <span>{formatSpotifyDuration(liveProgressMs)}</span>
              <span>{formatSpotifyDuration(activeTrack.durationMs)}</span>
            </div>
          </div>
        )}

        {safeUrl && (
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-[38px] px-3.5 py-2 rounded-xl bg-[#1DB954]/12 hover:bg-[#1DB954]/20 dark:bg-[#1DB954]/15 dark:hover:bg-[#1DB954]/25 border border-[#1DB954]/30 text-[#11632D] dark:text-[#4ADE80] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <SpotifyIcon className="w-3.5 h-3.5 text-[#1DB954] shrink-0" />
            <span>Open in Spotify</span>
            <ExternalLink className="w-3.5 h-3.5 opacity-80 shrink-0" aria-hidden="true" />
          </a>
        )}
      </section>
    );
  }

  // Own profile view
  if (!selfStatus) {
    return null;
  }

  const status = selfStatus.connectionStatus;
  const isConnected = status === 'connected';
  const needsReconnect = status === 'revoked' || status === 'expired' || status === 'error';

  if (isConnected && activeTrack) {
    const safeUrl = isSafeSpotifyUrl(activeTrack.trackUrl) ? activeTrack.trackUrl : '';
    const pct =
      activeTrack.durationMs > 0
        ? Math.min(100, Math.max(0, Math.round((liveProgressMs / activeTrack.durationMs) * 100)))
        : 0;
    const isHiddenFromProfile =
      !selfStatus.settings.showListeningActivity || !selfStatus.settings.displayOnProfile;

    return (
      <section
        aria-label="Your Spotify listening activity"
        className="bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 rounded-xl p-4 sm:p-5 space-y-3 shadow-[0_1px_2px_rgba(28,16,20,0.05)]"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <SpotifyIcon className="w-4 h-4 text-[#1DB954] shrink-0" />
            <span className="text-xs font-mono font-bold uppercase tracking-wider text-emerald-700 dark:text-[#1DB954] truncate">
              {activeTrack.itemType === 'episode' ? 'Listening to Episode' : 'Listening on Spotify'}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <SpotifyEqualizer />
            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                aria-label="Manage Spotify settings"
                title="Manage Spotify settings"
                className="w-7 h-7 rounded-lg hover:bg-[#F7EFF2] dark:hover:bg-zinc-800 text-[#6B5058] dark:text-zinc-400 flex items-center justify-center transition-colors cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3.5 min-w-0">
          <AlbumArtwork
            artworkUrl={activeTrack.artworkUrl}
            alt={activeTrack.albumName || activeTrack.trackName}
            sizeClass="w-16 h-16"
            iconClass="w-7 h-7"
          />
          <div className="min-w-0 flex-1">
            {safeUrl ? (
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[15px] font-bold text-[#1C1014] dark:text-zinc-100 hover:text-[#15803D] dark:hover:text-[#1DB954] hover:underline break-words leading-snug block"
              >
                {activeTrack.trackName}
              </a>
            ) : (
              <p className="text-[15px] font-bold text-[#1C1014] dark:text-zinc-100 break-words leading-snug">
                {activeTrack.trackName}
              </p>
            )}
            <p className="text-xs sm:text-[13px] font-medium text-[#5C434B] dark:text-zinc-300 break-words leading-snug mt-0.5">
              {activeTrack.artistName}
            </p>
            {activeTrack.albumName && (
              <p className="text-xs text-[#7A626A] dark:text-zinc-400 break-words leading-snug mt-0.5">
                on {activeTrack.albumName}
              </p>
            )}
          </div>
        </div>

        {activeTrack.durationMs > 0 && (
          <div className="space-y-1">
            <div className="h-1.5 w-full rounded-full bg-[#F3E8EB] dark:bg-zinc-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#1DB954] transition-[width] duration-700 ease-linear"
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono text-[#6B5058] dark:text-zinc-400 tabular-nums">
              <span>{formatSpotifyDuration(liveProgressMs)}</span>
              <span>{formatSpotifyDuration(activeTrack.durationMs)}</span>
            </div>
          </div>
        )}

        {isHiddenFromProfile && (
          <p className="text-[11px] text-[#6B5058] dark:text-zinc-400 bg-[#F7EFF2] dark:bg-zinc-800/80 px-2.5 py-1.5 rounded-lg">
            Hidden from visitors based on your Spotify privacy toggles.
          </p>
        )}

        {safeUrl && (
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-[38px] px-3.5 py-2 rounded-xl bg-[#1DB954]/12 hover:bg-[#1DB954]/20 dark:bg-[#1DB954]/15 dark:hover:bg-[#1DB954]/25 border border-[#1DB954]/30 text-[#11632D] dark:text-[#4ADE80] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <SpotifyIcon className="w-3.5 h-3.5 text-[#1DB954] shrink-0" />
            <span>Open in Spotify</span>
            <ExternalLink className="w-3.5 h-3.5 opacity-80 shrink-0" aria-hidden="true" />
          </a>
        )}
      </section>
    );
  }

  return (
    <section
      aria-label="Spotify connection"
      className="bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 rounded-xl p-4 sm:p-5 space-y-3 shadow-[0_1px_2px_rgba(28,16,20,0.05)]"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <SpotifyIcon className="w-4 h-4 text-[#1DB954] shrink-0" />
          <h2 className="text-sm font-bold text-[#1C1014] dark:text-zinc-100 truncate">
            Spotify Activity
          </h2>
        </div>
        {isConnected ? (
          <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
            Connected
          </span>
        ) : needsReconnect ? (
          <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
            Reconnect Needed
          </span>
        ) : null}
      </div>

      {selfStatus.lastError && (
        <div className="px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{selfStatus.lastError}</span>
        </div>
      )}

      {isConnected ? (
        <div className="space-y-2.5">
          <p className="text-xs text-[#5C434B] dark:text-zinc-400 leading-relaxed">
            {selfStatus.settings.showListeningActivity
              ? `Connected${selfStatus.spotifyDisplayName ? ` as ${selfStatus.spotifyDisplayName}` : ''}. Play music or a podcast on Spotify to share it live.`
              : 'Listening activity sharing is currently paused in Settings.'}
          </p>
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="w-full min-h-[38px] px-3.5 py-2 rounded-xl bg-[#F7EFF2] dark:bg-zinc-800 hover:bg-[#ECDCE1] dark:hover:bg-zinc-700 text-[#4C0519] dark:text-zinc-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Manage Spotify Settings</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          <p className="text-xs text-[#5C434B] dark:text-zinc-400 leading-relaxed">
            {needsReconnect
              ? 'Your Spotify connection needs to be authorized again to keep showing what you listen to.'
              : 'Connect your Spotify account to display what you are currently listening to on your profile, online list, and Messenger.'}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {onConnect && (
              <button
                type="button"
                onClick={onConnect}
                disabled={isConnecting || !selfStatus.configured || !selfStatus.tableReady}
                className="flex-1 min-h-[40px] px-3.5 py-2 rounded-xl bg-[#1DB954] hover:bg-[#1AA34A] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed"
              >
                {isConnecting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <SpotifyIcon className="w-3.5 h-3.5 text-white shrink-0" />
                )}
                <span>{needsReconnect ? 'Reconnect Spotify' : 'Connect Spotify'}</span>
              </button>
            )}
            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="min-h-[40px] px-3 py-2 rounded-xl bg-[#F7EFF2] dark:bg-zinc-800 hover:bg-[#ECDCE1] dark:hover:bg-zinc-700 text-[#4C0519] dark:text-zinc-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Settings</span>
              </button>
            )}
          </div>
          {(!selfStatus.configured || !selfStatus.tableReady) && (
            <p className="text-[11px] text-[#7A626A] dark:text-zinc-400">
              Open Settings &rarr; Spotify Integration for setup instructions.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

export function SpotifyMessengerStrip({
  activity,
}: {
  activity?: SpotifyPublicActivity | null;
}) {
  if (!activity?.isListening || !activity.track) return null;
  const track = activity.track;
  const safeUrl = isSafeSpotifyUrl(track.trackUrl) ? track.trackUrl : '';

  const content = (
    <div className="flex items-center justify-between gap-2.5 w-full min-w-0">
      <div className="flex items-center gap-2 min-w-0">
        <AlbumArtwork
          artworkUrl={track.artworkUrl}
          alt={track.albumName || track.trackName}
          sizeClass="w-7 h-7"
          iconClass="w-3.5 h-3.5"
          roundedClass="rounded-md"
        />
        <div className="min-w-0 flex items-center gap-1.5">
          <SpotifyIcon className="w-3.5 h-3.5 text-[#1DB954] shrink-0" />
          <p className="text-xs text-[#1C1014] dark:text-zinc-100 truncate">
            <span className="font-semibold text-[#15803D] dark:text-[#4ADE80]">Listening:</span>{' '}
            <span className="font-semibold">{track.trackName}</span>
            {track.artistName ? (
              <span className="text-[#5C434B] dark:text-zinc-400"> &mdash; {track.artistName}</span>
            ) : null}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        <SpotifyEqualizer />
        {safeUrl && (
          <ExternalLink className="w-3.5 h-3.5 text-[#15803D] dark:text-[#4ADE80]" aria-hidden="true" />
        )}
      </div>
    </div>
  );

  return (
    <div className="px-3 sm:px-4 py-1.5 bg-emerald-50/85 dark:bg-emerald-950/30 border-b border-emerald-200/80 dark:border-emerald-900/60 shrink-0">
      {safeUrl ? (
        <a
          href={safeUrl}
          target="_blank"
          rel="noopener noreferrer"
          title={`Open ${track.trackName} on Spotify`}
          className="block rounded-lg hover:bg-emerald-100/70 dark:hover:bg-emerald-900/30 px-1.5 py-0.5 -mx-1.5 transition-colors"
        >
          {content}
        </a>
      ) : (
        <div className="py-0.5">{content}</div>
      )}
    </div>
  );
}

export function SpotifyOnlineRowBadge({
  activity,
}: {
  activity?: SpotifyPublicActivity | null;
}) {
  if (!activity?.isListening || !activity.track) return null;
  const track = activity.track;
  const safeUrl = isSafeSpotifyUrl(track.trackUrl) ? track.trackUrl : '';
  const label = track.artistName
    ? `${track.trackName} · ${track.artistName}`
    : track.trackName;

  if (safeUrl) {
    return (
      <a
        href={safeUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        title={`Listening on Spotify: ${label}`}
        className="mt-1 inline-flex items-start gap-1.5 max-w-full px-2 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/45 border border-emerald-200/80 dark:border-emerald-800/70 text-[11px] font-medium text-[#11632D] dark:text-[#4ADE80] hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors"
      >
        <SpotifyIcon className="w-3 h-3 mt-0.5 text-[#1DB954] shrink-0" />
        <span className="break-words leading-snug text-left">{label}</span>
      </a>
    );
  }

  return (
    <div
      title={`Listening on Spotify: ${label}`}
      className="mt-1 inline-flex items-start gap-1.5 max-w-full px-2 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/45 border border-emerald-200/80 dark:border-emerald-800/70 text-[11px] font-medium text-[#11632D] dark:text-[#4ADE80]"
    >
      <SpotifyIcon className="w-3 h-3 mt-0.5 text-[#1DB954] shrink-0" />
      <span className="break-words leading-snug text-left">{label}</span>
    </div>
  );
}
