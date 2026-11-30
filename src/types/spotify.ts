export type SpotifyConnectionStatus =
  | 'connected'
  | 'disconnected'
  | 'revoked'
  | 'expired'
  | 'error';

export type SpotifyItemType = 'track' | 'episode';

export type SpotifySurface = 'profile' | 'online' | 'messenger' | 'all';

export interface SpotifyVisibilitySettings {
  showListeningActivity: boolean;
  displayOnProfile: boolean;
  displayInOnlineList: boolean;
  displayInMessenger: boolean;
}

export interface SpotifyTrackActivity {
  trackId: string;
  trackName: string;
  artistName: string;
  albumName: string;
  artworkUrl: string;
  trackUrl: string;
  durationMs: number;
  progressMs: number;
  isPlaying: boolean;
  itemType: SpotifyItemType;
  updatedAt: string | null;
}

export interface SpotifyPublicActivity {
  userId: string;
  isListening: boolean;
  track: SpotifyTrackActivity | null;
}

export interface SpotifySelfStatus {
  configured: boolean;
  missingSetup: string[];
  tableReady: boolean;
  connectionStatus: SpotifyConnectionStatus;
  spotifyUserId: string;
  spotifyDisplayName: string;
  settings: SpotifyVisibilitySettings;
  activity: SpotifyTrackActivity | null;
  lastError: string | null;
  updatedAt: string | null;
}

export const DEFAULT_SPOTIFY_SETTINGS: SpotifyVisibilitySettings = {
  showListeningActivity: true,
  displayOnProfile: true,
  displayInOnlineList: true,
  displayInMessenger: true,
};
