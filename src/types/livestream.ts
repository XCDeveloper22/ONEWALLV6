export type LiveStreamSourceMode = 'camera' | 'screen' | 'obs';
export type ScreenOrientation = 'landscape' | 'portrait' | 'square';

export interface LiveStreamRecord {
  id: string;
  code: string;
  host_id: string;
  host_name: string;
  host_avatar: string;
  host_is_owner: boolean;
  host_is_developer?: boolean;
  host_is_verified: boolean;
  title: string;
  category: string;
  source_mode: LiveStreamSourceMode;
  fps: 30 | 60 | 120 | 250;
  video_width?: number;
  video_height?: number;
  orientation?: ScreenOrientation;
  resolution_label?: string;
  is_live: boolean;
  obs_connected: boolean;
  viewer_count: number;
  started_at: string;
  updated_at: string;
  ended_at: string | null;
}

export interface CreateLiveStreamResponse {
  stream: LiveStreamRecord;
  streamKey: string;
  whipUrl: string;
  watchPath: string;
  serverBacked?: boolean;
}

export interface LiveChatMessage {
  id: string;
  stream_code: string;
  user_id: string;
  author_name: string;
  author_avatar: string;
  author_is_owner: boolean;
  author_is_developer?: boolean;
  author_is_verified: boolean;
  body: string;
  created_at: string;
}

export interface LiveReactionBurst {
  id: string;
  emoji: string;
  user_id: string;
  author_name: string;
}

export interface LiveViewerPresence {
  user_id: string;
  display_name: string;
  avatar_url: string;
  is_owner: boolean;
  is_developer?: boolean;
  is_verified: boolean;
  role: 'host' | 'viewer';
  joined_at: string;
}

export interface LiveVideoMetaPayload {
  width: number;
  height: number;
  orientation: ScreenOrientation;
  tierLabel: string;
  fps?: number | null;
  adaptiveTierLabel?: string;
  rotationDeg?: 0 | 90 | 180 | 270;
}

export type LiveSignalPayload =
  | {
      type: 'viewer-join';
      from: string;
    }
  | {
      type: 'offer' | 'answer';
      from: string;
      to: string;
      sdp: RTCSessionDescriptionInit;
    }
  | {
      type: 'ice-candidate';
      from: string;
      to: string;
      candidate: RTCIceCandidateInit;
    }
  | {
      type: 'video-meta';
      from: string;
      meta: LiveVideoMetaPayload;
    }
  | {
      type: 'chat';
      message: LiveChatMessage;
    }
  | {
      type: 'reaction';
      burst: LiveReactionBurst;
    }
  | {
      type: 'stream-ended';
      by: string;
    };
