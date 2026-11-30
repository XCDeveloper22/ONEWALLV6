import type { RealtimeChannel, User } from '@supabase/supabase-js';
import {
  ArrowLeft,
  Camera,
  Check,
  Copy,
  Eye,
  EyeOff,
  Flame,
  Gauge,
  Globe,
  Heart,
  Link2,
  Loader2,
  Maximize2,
  MessageCircle,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  Monitor,
  MonitorOff,
  PictureInPicture2,
  Radio,
  RefreshCw,
  RotateCw,
  Send,
  Share2,
  SlidersHorizontal,
  SwitchCamera,
  Terminal,
  UserPlus,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type AdaptiveQualityState,
  applyAdaptiveSenderEncoding,
  applyScreenFpsConstraints,
  classifyVideoDimensions,
  evaluatePeerQualityAndAdapt,
  getMinimumTierForDimensions,
  preferHighResVideoCodecs,
  readTrackDimensions,
  readVideoElementDimensions,
  SCREEN_RESOLUTION_LADDER,
  SCREEN_SHARE_FPS_OPTIONS,
  type ScreenShareFps,
  startDisplayCaptureWithFps,
  type VideoDimensionsInfo,
} from '../lib/screenShare';
import {
  buildLiveWatchUrl,
  createLiveStreamSession,
  endLiveStreamSession,
  extractLiveCodeFromInput,
  fetchLiveStreamByCode,
  fetchLiveStreams,
  formatLiveSourceLabel,
  submitWhipAnswer,
  updateLiveStreamSession,
} from '../services/livestreamService';
import { supabase } from '../supabaseClient';
import type {
  LiveChatMessage,
  LiveReactionBurst,
  LiveSignalPayload,
  LiveStreamRecord,
  LiveStreamSourceMode,
  LiveVideoMetaPayload,
  LiveViewerPresence,
} from '../types/livestream';
import type { ResolvedMemberProfile } from './ProfileView';
import { UserBadges } from './RoleBadge';

interface LiveStreamViewProps {
  user: User;
  displayName: string;
  avatarUrl: string | null;
  isOwner: boolean;
  isDeveloper?: boolean;
  isVerified: boolean;
  accountSlot: string;
  membersMap: Record<string, ResolvedMemberProfile>;
  developerUserIds?: string[];
  initialStreamCode?: string | null;
  isSectionVisible?: boolean;
  onActiveStreamCodeChange?: (code: string | null) => void;
  onOpenProfile: (userId: string) => void;
  onShareStreamToFeed?: (stream: LiveStreamRecord, watchUrl: string) => void;
  onShareStreamToWorldChat?: (stream: LiveStreamRecord, watchUrl: string) => void;
  onFollowHost?: (hostId: string) => void;
  followingIds?: Set<string>;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
  ],
};

const LIVE_CATEGORIES = [
  'Just Chatting',
  'Gaming',
  'Music & Chill',
  'Study With Me',
  'Campus / IRL',
  'Creative',
];

const REACTION_EMOJIS = ['❤️', '🔥', '👏', '😮', '🎉'];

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

function formatStreamDuration(startedAt: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(startedAt)) / 1000));
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatClock(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return 'Now';
  }
}

type VideoRotationDeg = 0 | 90 | 180 | 270;

function nextRotationStep(deg: VideoRotationDeg): VideoRotationDeg {
  if (deg === 0) return 270;
  if (deg === 270) return 90;
  if (deg === 90) return 180;
  return 0;
}

function getEffectiveVideoDimensions(
  dims: VideoDimensionsInfo | null,
  rotationDeg: VideoRotationDeg,
): VideoDimensionsInfo | null {
  if (!dims) return null;
  if (rotationDeg === 90 || rotationDeg === 270) {
    return classifyVideoDimensions(dims.height, dims.width, dims.fps) ?? dims;
  }
  return dims;
}

function computeFittedBoxDimensions(
  stageSize: { width: number; height: number },
  dims: VideoDimensionsInfo | null,
): { width: number | null; height: number | null; cssRatio: string } {
  const ratio = dims?.aspectRatio ?? 16 / 9;
  const cssRatio = dims ? `${dims.width} / ${dims.height}` : '16 / 9';
  if (stageSize.width > 0 && stageSize.height > 0) {
    const stageRatio = stageSize.width / stageSize.height;
    if (stageRatio > ratio) {
      const height = stageSize.height;
      const width = Math.max(1, Math.floor(height * ratio));
      return { width, height, cssRatio };
    }
    const width = stageSize.width;
    const height = Math.max(1, Math.floor(width / ratio));
    return { width, height, cssRatio };
  }
  return { width: null, height: null, cssRatio };
}

function computeFittedVideoStyle(
  stageSize: { width: number; height: number },
  dims: VideoDimensionsInfo | null,
): React.CSSProperties {
  const fitted = computeFittedBoxDimensions(stageSize, dims);
  if (fitted.width !== null && fitted.height !== null) {
    return {
      width: `${fitted.width}px`,
      height: `${fitted.height}px`,
      aspectRatio: fitted.cssRatio,
    };
  }
  if (dims?.orientation === 'portrait') {
    return { aspectRatio: fitted.cssRatio, height: '100%', maxWidth: '100%' };
  }
  return { aspectRatio: fitted.cssRatio, width: '100%', maxHeight: '100%' };
}

function getRotatedVideoInnerStyle(
  stageSize: { width: number; height: number },
  dims: VideoDimensionsInfo | null,
  rotationDeg: VideoRotationDeg,
): React.CSSProperties | undefined {
  if (rotationDeg === 0) return undefined;
  if (rotationDeg === 180) {
    return { transform: 'rotate(180deg)' };
  }
  const fitted = computeFittedBoxDimensions(stageSize, dims);
  if (fitted.width !== null && fitted.height !== null) {
    return {
      width: `${fitted.height}px`,
      height: `${fitted.width}px`,
      maxWidth: 'none',
      maxHeight: 'none',
      flexShrink: 0,
      transform: `rotate(${rotationDeg}deg)`,
    };
  }
  return { transform: `rotate(${rotationDeg}deg)` };
}

function formatOrientationLabel(orientation: VideoDimensionsInfo['orientation']): string {
  if (orientation === 'portrait') return 'Portrait';
  if (orientation === 'square') return 'Square';
  return 'Landscape';
}

export function LiveStreamView({
  user,
  displayName,
  avatarUrl,
  isOwner,
  isDeveloper = false,
  isVerified,
  accountSlot,
  membersMap,
  developerUserIds = [],
  initialStreamCode,
  isSectionVisible = true,
  onActiveStreamCodeChange,
  onOpenProfile,
  onShareStreamToFeed,
  onShareStreamToWorldChat,
  onFollowHost,
  followingIds,
}: LiveStreamViewProps) {
  const [viewMode, setViewMode] = useState<'lobby' | 'studio' | 'watch'>('lobby');
  const [streams, setStreams] = useState<LiveStreamRecord[]>([]);
  const [isLoadingStreams, setIsLoadingStreams] = useState(true);
  const [sourceFilter, setSourceFilter] = useState<'all' | LiveStreamSourceMode>('all');
  const [joinInput, setJoinInput] = useState('');
  const [lobbyNotice, setLobbyNotice] = useState<string | null>(null);

  // Studio / Broadcaster state
  const [studioTitle, setStudioTitle] = useState(() => `${displayName}'s Live`);
  const [studioCategory, setStudioCategory] = useState('Just Chatting');
  const [studioSource, setStudioSource] = useState<LiveStreamSourceMode>('camera');
  const [studioFps, setStudioFps] = useState<ScreenShareFps>(60);
  const [cameraDevices, setCameraDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [cameraFacing, setCameraFacing] = useState<'user' | 'environment'>('user');
  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(true);
  const [isBroadcasting, setIsBroadcasting] = useState(false);
  const [isPreparingBroadcast, setIsPreparingBroadcast] = useState(false);
  const [activeStudioStream, setActiveStudioStream] = useState<LiveStreamRecord | null>(null);
  const [studioStreamKey, setStudioStreamKey] = useState('');
  const [studioWhipUrl, setStudioWhipUrl] = useState('');
  const [obsConnected, setObsConnected] = useState(false);
  const [obsWaitingStatus, setObsWaitingStatus] = useState<
    'idle' | 'ready' | 'connected' | 'disconnected'
  >('idle');
  const [studioNotice, setStudioNotice] = useState<string | null>(null);
  const [copiedKeyField, setCopiedKeyField] = useState<'url' | 'key' | 'link' | null>(null);

  // Viewer Watch state
  const [watchedStream, setWatchedStream] = useState<LiveStreamRecord | null>(null);
  const [watchedCode, setWatchedCode] = useState<string | null>(null);
  const [isLoadingWatch, setIsLoadingWatch] = useState(false);
  const [watchStatus, setWatchStatus] = useState<'connecting' | 'live' | 'ended' | 'not-found'>(
    'connecting',
  );
  const [viewerMuted, setViewerMuted] = useState(false);
  const [viewerAutoplayBlocked, setViewerAutoplayBlocked] = useState(false);
  const [isPlayerFullscreen, setIsPlayerFullscreen] = useState(false);
  const [isStudioFullscreen, setIsStudioFullscreen] = useState(false);
  const [showOverlayChat, setShowOverlayChat] = useState(true);
  const [copiedWatchLink, setCopiedWatchLink] = useState(false);

  // Automatic orientation, 4K & adaptive quality telemetry
  const [studioDimensions, setStudioDimensions] = useState<VideoDimensionsInfo | null>(null);
  const [studioAdaptiveLabel, setStudioAdaptiveLabel] = useState<string>('4K Auto');
  const [studioRotation, setStudioRotation] = useState<VideoRotationDeg>(0);
  const [watchDimensions, setWatchDimensions] = useState<VideoDimensionsInfo | null>(null);
  const [watchAdaptiveLabel, setWatchAdaptiveLabel] = useState<string | null>(null);
  const [watchHostRotation, setWatchHostRotation] = useState<VideoRotationDeg>(0);
  const [watchRotationOverride, setWatchRotationOverride] = useState<VideoRotationDeg | null>(null);
  const [studioStageSize, setStudioStageSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [watchStageSize, setWatchStageSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  // Shared Room Presence, Chat & Reactions
  const [roomViewers, setRoomViewers] = useState<LiveViewerPresence[]>([]);
  const [chatMessages, setChatMessages] = useState<LiveChatMessage[]>([]);
  const [chatDraft, setChatDraft] = useState('');
  const [floatingBursts, setFloatingBursts] = useState<LiveReactionBurst[]>([]);
  const [, setDurationTick] = useState(0);

  // Media & WebRTC Refs
  const studioPreviewVideoRef = useRef<HTMLVideoElement>(null);
  const studioStageRef = useRef<HTMLDivElement>(null);
  const studioStageAreaRef = useRef<HTMLDivElement>(null);
  const watchVideoRef = useRef<HTMLVideoElement>(null);
  const watchContainerRef = useRef<HTMLDivElement>(null);
  const watchStageRef = useRef<HTMLDivElement>(null);
  const watchStageAreaRef = useRef<HTMLDivElement>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const overlayChatScrollRef = useRef<HTMLDivElement>(null);

  const localCameraStreamRef = useRef<MediaStream | null>(null);
  const localScreenStreamRef = useRef<MediaStream | null>(null);
  const obsInboundStreamRef = useRef<MediaStream | null>(null);
  const obsPeerConnRef = useRef<RTCPeerConnection | null>(null);
  const obsEventSourceRef = useRef<EventSource | null>(null);

  const lobbyChannelRef = useRef<RealtimeChannel | null>(null);
  const liveRoomChannelRef = useRef<RealtimeChannel | null>(null);
  const viewerPeersRef = useRef<
    Map<
      string,
      {
        pc: RTCPeerConnection;
        audioSender: RTCRtpSender | null;
        videoSender: RTCRtpSender | null;
        qualityState: AdaptiveQualityState;
      }
    >
  >(new Map());
  const watchHostPeerRef = useRef<{
    pc: RTCPeerConnection;
    hostId: string | null;
    pendingIce: RTCIceCandidateInit[];
  } | null>(null);
  const remoteWatchStreamRef = useRef<MediaStream | null>(null);

  const studioSourceRef = useRef(studioSource);
  studioSourceRef.current = studioSource;
  const studioFpsRef = useRef(studioFps);
  studioFpsRef.current = studioFps;
  const micEnabledRef = useRef(micEnabled);
  micEnabledRef.current = micEnabled;
  const camEnabledRef = useRef(camEnabled);
  camEnabledRef.current = camEnabled;
  const isBroadcastingRef = useRef(isBroadcasting);
  isBroadcastingRef.current = isBroadcasting;
  const activeStudioStreamRef = useRef(activeStudioStream);
  activeStudioStreamRef.current = activeStudioStream;
  const studioStreamKeyRef = useRef(studioStreamKey);
  studioStreamKeyRef.current = studioStreamKey;
  const studioDimensionsRef = useRef(studioDimensions);
  studioDimensionsRef.current = studioDimensions;
  const studioAdaptiveLabelRef = useRef(studioAdaptiveLabel);
  studioAdaptiveLabelRef.current = studioAdaptiveLabel;
  const studioRotationRef = useRef(studioRotation);
  studioRotationRef.current = studioRotation;
  const handledInitialCodeRef = useRef<string | null>(null);

  const lobbyPresenceStreamsRef = useRef<LiveStreamRecord[]>([]);
  const streamsRef = useRef<LiveStreamRecord[]>([]);
  streamsRef.current = streams;

  const mergeStreamsList = useCallback((primary: LiveStreamRecord[]) => {
    const byCode = new Map<string, LiveStreamRecord>();
    for (const s of lobbyPresenceStreamsRef.current) {
      if (s?.code && s.is_live) byCode.set(s.code, s);
    }
    for (const s of primary) {
      if (s?.code && s.is_live) byCode.set(s.code, s);
    }
    return Array.from(byCode.values()).sort(
      (a, b) => Date.parse(b.started_at || '') - Date.parse(a.started_at || ''),
    );
  }, []);

  const refreshStreamsList = useCallback(async () => {
    try {
      const list = await fetchLiveStreams();
      setStreams(mergeStreamsList(list));
    } finally {
      setIsLoadingStreams(false);
    }
  }, [mergeStreamsList]);

  const refreshCameraDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videos = devices.filter((d) => d.kind === 'videoinput');
      setCameraDevices(videos);
    } catch {
      // Ignore device enumeration issues
    }
  }, []);

  // Lobby sync via Supabase Presence + broadcast + periodic refresh
  useEffect(() => {
    void refreshStreamsList();
    void refreshCameraDevices();

    const lobbyChannel = supabase
      .channel('onewall-livestream-lobby', {
        config: { presence: { key: user.id } },
      })
      .on('presence', { event: 'sync' }, () => {
        const state = lobbyChannel.presenceState<{ stream?: LiveStreamRecord }>();
        const present: LiveStreamRecord[] = [];
        for (const entries of Object.values(state)) {
          if (Array.isArray(entries)) {
            for (const entry of entries) {
              if (entry?.stream?.code && entry.stream.is_live) {
                present.push(entry.stream);
              }
            }
          }
        }
        lobbyPresenceStreamsRef.current = present;
        setStreams((prev) => {
          const merged = new Map<string, LiveStreamRecord>();
          for (const item of prev) {
            if (item?.code && item.is_live) merged.set(item.code, item);
          }
          for (const item of present) {
            merged.set(item.code, item);
          }
          return Array.from(merged.values()).sort(
            (a, b) => Date.parse(b.started_at || '') - Date.parse(a.started_at || ''),
          );
        });
      })
      .on('broadcast', { event: 'live-updated' }, ({ payload }) => {
        const stream = (payload as { stream?: LiveStreamRecord })?.stream;
        if (!stream?.code) return;
        setStreams((prev) => {
          if (!stream.is_live) {
            return prev.filter((item) => item.code !== stream.code);
          }
          const exists = prev.some((item) => item.code === stream.code);
          if (!exists) return [stream, ...prev];
          return prev.map((item) => (item.code === stream.code ? stream : item));
        });
        setWatchedStream((prev) => (prev && prev.code === stream.code ? stream : prev));
      })
      .on('broadcast', { event: 'live-ended' }, ({ payload }) => {
        const code = (payload as { code?: string })?.code;
        if (!code) return;
        lobbyPresenceStreamsRef.current = lobbyPresenceStreamsRef.current.filter(
          (item) => item.code !== code,
        );
        setStreams((prev) => prev.filter((item) => item.code !== code));
        setWatchedStream((prev) =>
          prev && prev.code === code ? { ...prev, is_live: false, ended_at: new Date().toISOString() } : prev,
        );
      })
      .subscribe();

    lobbyChannelRef.current = lobbyChannel;
    const pollId = window.setInterval(() => {
      if (isSectionVisible) {
        void refreshStreamsList();
      }
    }, 15000);

    return () => {
      window.clearInterval(pollId);
      lobbyChannelRef.current = null;
      void lobbyChannel.untrack().finally(() => {
        void supabase.removeChannel(lobbyChannel);
      });
    };
  }, [isSectionVisible, refreshCameraDevices, refreshStreamsList, user.id]);

  // Live duration ticker for active watch or broadcast
  useEffect(() => {
    if (!isBroadcasting && viewMode !== 'watch') return;
    const id = window.setInterval(() => setDurationTick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, [isBroadcasting, viewMode]);

  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
    const overlayEl = overlayChatScrollRef.current;
    if (overlayEl) {
      overlayEl.scrollTop = overlayEl.scrollHeight;
    }
  }, [chatMessages.length]);

  // Keep fullscreen state in sync with browser Esc / native exit
  useEffect(() => {
    const onFsChange = () => {
      const fsEl = document.fullscreenElement;
      if (!fsEl) {
        setIsPlayerFullscreen(false);
        setIsStudioFullscreen(false);
      } else {
        setIsPlayerFullscreen(fsEl === watchStageRef.current);
        setIsStudioFullscreen(fsEl === studioStageRef.current);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Measure available video stage bounds dynamically for orientation-faithful sizing
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const observers: ResizeObserver[] = [];

    if (watchStageAreaRef.current) {
      const ro = new ResizeObserver((entries) => {
        const rect = entries[0]?.contentRect;
        if (rect) {
          setWatchStageSize({
            width: Math.floor(rect.width),
            height: Math.floor(rect.height),
          });
        }
      });
      ro.observe(watchStageAreaRef.current);
      observers.push(ro);
    }

    if (studioStageAreaRef.current) {
      const ro = new ResizeObserver((entries) => {
        const rect = entries[0]?.contentRect;
        if (rect) {
          setStudioStageSize({
            width: Math.floor(rect.width),
            height: Math.floor(rect.height),
          });
        }
      });
      ro.observe(studioStageAreaRef.current);
      observers.push(ro);
    }

    return () => {
      observers.forEach((ro) => ro.disconnect());
    };
  }, [viewMode, isPlayerFullscreen, isStudioFullscreen, showOverlayChat]);

  const triggerReactionBurst = useCallback((burst: LiveReactionBurst) => {
    setFloatingBursts((prev) => [...prev.slice(-14), burst]);
    window.setTimeout(() => {
      setFloatingBursts((prev) => prev.filter((b) => b.id !== burst.id));
    }, 2400);
  }, []);

  const getActiveStudioMediaStream = useCallback((): MediaStream | null => {
    if (studioSourceRef.current === 'obs') {
      return obsInboundStreamRef.current;
    }
    if (studioSourceRef.current === 'screen') {
      return localScreenStreamRef.current;
    }
    return localCameraStreamRef.current;
  }, []);

  const getActiveStudioTracks = useCallback((): {
    audioTrack: MediaStreamTrack | null;
    videoTrack: MediaStreamTrack | null;
  } => {
    if (studioSourceRef.current === 'obs') {
      const s = obsInboundStreamRef.current;
      const a = s?.getAudioTracks()[0] ?? localCameraStreamRef.current?.getAudioTracks()[0] ?? null;
      const v = s?.getVideoTracks()[0] ?? null;
      return { audioTrack: a, videoTrack: v };
    }
    if (studioSourceRef.current === 'screen') {
      const screenV = localScreenStreamRef.current?.getVideoTracks()[0] ?? null;
      const screenA = localScreenStreamRef.current?.getAudioTracks()[0] ?? null;
      const micA = localCameraStreamRef.current?.getAudioTracks()[0] ?? null;
      if (micA) micA.enabled = micEnabledRef.current;
      return {
        audioTrack: micEnabledRef.current ? micA ?? screenA : screenA,
        videoTrack: screenV,
      };
    }
    const camV = camEnabledRef.current
      ? localCameraStreamRef.current?.getVideoTracks()[0] ?? null
      : null;
    const camA = localCameraStreamRef.current?.getAudioTracks()[0] ?? null;
    if (camA) camA.enabled = micEnabledRef.current;
    if (camV) camV.enabled = camEnabledRef.current;
    return { audioTrack: camA, videoTrack: camV };
  }, []);

  const broadcastHostVideoMeta = useCallback(
    (dims: VideoDimensionsInfo, adaptiveLabel?: string, rotationDeg?: VideoRotationDeg) => {
      if (!liveRoomChannelRef.current || !isBroadcastingRef.current) return;
      const meta: LiveVideoMetaPayload = {
        width: dims.width,
        height: dims.height,
        orientation: dims.orientation,
        tierLabel: dims.tierLabel,
        fps: dims.fps ?? studioFpsRef.current,
        adaptiveTierLabel: adaptiveLabel ?? studioAdaptiveLabelRef.current,
        rotationDeg: rotationDeg ?? studioRotationRef.current,
      };
      void liveRoomChannelRef.current.send({
        type: 'broadcast',
        event: 'live-signal',
        payload: {
          type: 'video-meta',
          from: user.id,
          meta,
        } satisfies LiveSignalPayload,
      });
    },
    [user.id],
  );

  const syncStudioDimensions = useCallback(() => {
    const { videoTrack } = getActiveStudioTracks();
    const dims = readVideoElementDimensions(studioPreviewVideoRef.current, videoTrack);
    if (!dims) return;
    setStudioDimensions((prev) => {
      const changed =
        !prev ||
        prev.width !== dims.width ||
        prev.height !== dims.height ||
        prev.orientation !== dims.orientation ||
        prev.tierLabel !== dims.tierLabel ||
        prev.fps !== dims.fps;
      if (!changed) return prev;
      broadcastHostVideoMeta(dims);
      return dims;
    });
  }, [broadcastHostVideoMeta, getActiveStudioTracks]);

  const syncWatchDimensions = useCallback(() => {
    const track = remoteWatchStreamRef.current?.getVideoTracks()[0] ?? null;
    const dims = readVideoElementDimensions(watchVideoRef.current, track);
    if (!dims) return;
    setWatchDimensions((prev) => {
      if (
        prev &&
        prev.width === dims.width &&
        prev.height === dims.height &&
        prev.orientation === dims.orientation &&
        prev.tierLabel === dims.tierLabel
      ) {
        return prev;
      }
      return dims;
    });
  }, []);

  const attachStudioPreview = useCallback(() => {
    const el = studioPreviewVideoRef.current;
    if (!el) return;
    const stream = getActiveStudioMediaStream();
    if (
      stream &&
      (studioSourceRef.current !== 'camera' ||
        camEnabledRef.current ||
        stream.getVideoTracks().length > 0)
    ) {
      if (el.srcObject !== stream) {
        el.srcObject = stream;
      }
      void el.play().catch(() => {});
      window.setTimeout(() => syncStudioDimensions(), 120);
    } else {
      el.srcObject = null;
      setStudioDimensions(null);
    }
  }, [getActiveStudioMediaStream, syncStudioDimensions]);

  const pushTracksToAllViewers = useCallback(async () => {
    const { audioTrack, videoTrack } = getActiveStudioTracks();
    const fps = studioFpsRef.current;
    const dims = readVideoElementDimensions(studioPreviewVideoRef.current, videoTrack);

    for (const [viewerId, entry] of viewerPeersRef.current.entries()) {
      try {
        if (entry.audioSender) {
          if (entry.audioSender.track !== audioTrack) {
            await entry.audioSender.replaceTrack(audioTrack);
          }
        } else if (audioTrack) {
          const t = entry.pc.addTransceiver(audioTrack, { direction: 'sendonly' });
          entry.audioSender = t.sender;
        }

        if (entry.videoSender) {
          if (entry.videoSender.track !== videoTrack) {
            await entry.videoSender.replaceTrack(videoTrack);
          }
          if (videoTrack) {
            await applyAdaptiveSenderEncoding(entry.videoSender, {
              fps,
              tierIndex: entry.qualityState.tierIndex,
              sourceWidth: dims?.width,
              sourceHeight: dims?.height,
              isScreenShare: studioSourceRef.current === 'screen',
            });
          }
        } else if (videoTrack) {
          const t = entry.pc.addTransceiver(videoTrack, { direction: 'sendonly' });
          preferHighResVideoCodecs(t);
          entry.videoSender = t.sender;
          await applyAdaptiveSenderEncoding(t.sender, {
            fps,
            tierIndex: entry.qualityState.tierIndex,
            sourceWidth: dims?.width,
            sourceHeight: dims?.height,
            isScreenShare: studioSourceRef.current === 'screen',
          });
          if (liveRoomChannelRef.current && entry.pc.signalingState === 'stable') {
            const offer = await entry.pc.createOffer();
            await entry.pc.setLocalDescription(offer);
            void liveRoomChannelRef.current.send({
              type: 'broadcast',
              event: 'live-signal',
              payload: {
                type: 'offer',
                from: user.id,
                to: viewerId,
                sdp: offer,
              } satisfies LiveSignalPayload,
            });
          }
        }
      } catch {
        // Ignore transient track replacement failure
      }
    }

    if (dims) {
      broadcastHostVideoMeta(dims);
    }
  }, [broadcastHostVideoMeta, getActiveStudioTracks, user.id]);

  // Monitor studio dimension changes (e.g. phone rotation / window resize) + WebRTC adaptive quality loop
  useEffect(() => {
    if (viewMode !== 'studio') return;
    const dimTimer = window.setInterval(() => {
      syncStudioDimensions();
    }, 1200);

    const adaptiveTimer = window.setInterval(() => {
      if (!isBroadcastingRef.current || viewerPeersRef.current.size === 0) return;
      void (async () => {
        const dims = studioDimensionsRef.current;
        const { videoTrack } = getActiveStudioTracks();
        if (!videoTrack) return;
        const minTier = getMinimumTierForDimensions(dims?.width, dims?.height);
        let maxTierUsed = minTier;

        for (const [, entry] of viewerPeersRef.current.entries()) {
          if (entry.pc.connectionState !== 'connected') continue;
          if (entry.qualityState.tierIndex < minTier) {
            entry.qualityState.tierIndex = minTier;
          }
          const result = await evaluatePeerQualityAndAdapt(
            entry.pc,
            entry.qualityState,
            studioFpsRef.current,
            minTier,
          );
          entry.qualityState = result.nextState;
          maxTierUsed = Math.max(maxTierUsed, result.nextState.tierIndex);
          if (result.changed && entry.videoSender) {
            await applyAdaptiveSenderEncoding(entry.videoSender, {
              fps: studioFpsRef.current,
              tierIndex: result.nextState.tierIndex,
              sourceWidth: dims?.width,
              sourceHeight: dims?.height,
              isScreenShare: studioSourceRef.current === 'screen',
            });
          }
        }

        const activeTier = SCREEN_RESOLUTION_LADDER[maxTierUsed];
        const nextLabel =
          maxTierUsed <= minTier
            ? `${dims?.tierLabel || activeTier.label} Auto`
            : `Adaptive · ${activeTier.label}`;
        if (nextLabel !== studioAdaptiveLabelRef.current) {
          setStudioAdaptiveLabel(nextLabel);
          if (dims) broadcastHostVideoMeta(dims, nextLabel);
        }
      })();
    }, 2500);

    return () => {
      window.clearInterval(dimTimer);
      window.clearInterval(adaptiveTimer);
    };
  }, [broadcastHostVideoMeta, getActiveStudioTracks, syncStudioDimensions, viewMode]);

  // Monitor viewer video dimensions dynamically + inbound-rtp stats while watching
  useEffect(() => {
    if (viewMode !== 'watch' || watchStatus !== 'live') return;
    syncWatchDimensions();

    const timer = window.setInterval(() => {
      syncWatchDimensions();
      const pc = watchHostPeerRef.current?.pc;
      if (!pc) return;
      void pc
        .getStats()
        .then((stats) => {
          stats.forEach((report) => {
            if (report.type === 'inbound-rtp' && report.kind === 'video') {
              const fw = (report as { frameWidth?: number }).frameWidth;
              const fh = (report as { frameHeight?: number }).frameHeight;
              const fps = (report as { framesPerSecond?: number }).framesPerSecond;
              if (typeof fw === 'number' && typeof fh === 'number' && fw > 0 && fh > 0) {
                const parsed = classifyVideoDimensions(fw, fh, fps ?? null);
                if (parsed) {
                  setWatchDimensions((prev) =>
                    prev &&
                    prev.width === parsed.width &&
                    prev.height === parsed.height &&
                    prev.fps === parsed.fps
                      ? prev
                      : parsed,
                  );
                }
              }
            }
          });
        })
        .catch(() => {});
    }, 1500);

    return () => window.clearInterval(timer);
  }, [syncWatchDimensions, viewMode, watchStatus]);

  const closeRoomChannelAndPeers = useCallback(() => {
    for (const entry of viewerPeersRef.current.values()) {
      try {
        entry.pc.close();
      } catch {
        // Ignore
      }
    }
    viewerPeersRef.current.clear();

    if (watchHostPeerRef.current) {
      try {
        watchHostPeerRef.current.pc.close();
      } catch {
        // Ignore
      }
      watchHostPeerRef.current = null;
    }

    remoteWatchStreamRef.current = null;
    if (watchVideoRef.current) {
      watchVideoRef.current.srcObject = null;
    }
    setWatchDimensions(null);
    setWatchAdaptiveLabel(null);
    setWatchHostRotation(0);
    setWatchRotationOverride(null);

    if (liveRoomChannelRef.current) {
      const ch = liveRoomChannelRef.current;
      liveRoomChannelRef.current = null;
      void ch.untrack().finally(() => {
        void supabase.removeChannel(ch);
      });
    }
    setRoomViewers([]);
  }, []);

  const stopObsBridge = useCallback(() => {
    if (obsEventSourceRef.current) {
      obsEventSourceRef.current.close();
      obsEventSourceRef.current = null;
    }
    if (obsPeerConnRef.current) {
      try {
        obsPeerConnRef.current.close();
      } catch {
        // Ignore
      }
      obsPeerConnRef.current = null;
    }
    if (obsInboundStreamRef.current) {
      obsInboundStreamRef.current.getTracks().forEach((t) => t.stop());
      obsInboundStreamRef.current = null;
    }
    setObsConnected(false);
    setObsWaitingStatus('idle');
  }, []);

  const stopLocalMediaSources = useCallback(() => {
    if (localCameraStreamRef.current) {
      localCameraStreamRef.current.getTracks().forEach((t) => t.stop());
      localCameraStreamRef.current = null;
    }
    if (localScreenStreamRef.current) {
      localScreenStreamRef.current.getTracks().forEach((t) => t.stop());
      localScreenStreamRef.current = null;
    }
    if (studioPreviewVideoRef.current) {
      studioPreviewVideoRef.current.srcObject = null;
    }
  }, []);

  const stopBroadcastCleanly = useCallback(async () => {
    const currentStream = activeStudioStreamRef.current;
    const currentKey = studioStreamKeyRef.current;

    if (currentStream && liveRoomChannelRef.current) {
      try {
        await liveRoomChannelRef.current.send({
          type: 'broadcast',
          event: 'live-signal',
          payload: { type: 'stream-ended', by: user.id } satisfies LiveSignalPayload,
        });
      } catch {
        // Ignore
      }
    }

    if (currentStream && lobbyChannelRef.current) {
      void lobbyChannelRef.current.untrack();
      void lobbyChannelRef.current.send({
        type: 'broadcast',
        event: 'live-ended',
        payload: { code: currentStream.code },
      });
    }

    if (currentStream && currentKey) {
      await endLiveStreamSession(currentStream.code, currentKey);
    }

    closeRoomChannelAndPeers();
    stopObsBridge();
    stopLocalMediaSources();
    setIsBroadcasting(false);
    setActiveStudioStream(null);
    setStudioStreamKey('');
    setStudioWhipUrl('');
    onActiveStreamCodeChange?.(null);
    void refreshStreamsList();
  }, [
    closeRoomChannelAndPeers,
    onActiveStreamCodeChange,
    refreshStreamsList,
    stopLocalMediaSources,
    stopObsBridge,
    user.id,
  ]);

  useEffect(() => {
    return () => {
      const stream = activeStudioStreamRef.current;
      const key = studioStreamKeyRef.current;
      if (stream && key) {
        void endLiveStreamSession(stream.code, key);
      }
      closeRoomChannelAndPeers();
      stopObsBridge();
      stopLocalMediaSources();
    };
  }, [closeRoomChannelAndPeers, stopLocalMediaSources, stopObsBridge]);

  // Acquire local camera/mic preview for Phone / Desktop Camera
  const startCameraSource = useCallback(
    async (explicitDeviceId?: string, facingOverride?: 'user' | 'environment') => {
      setStudioNotice(null);
      if (localCameraStreamRef.current) {
        localCameraStreamRef.current.getTracks().forEach((t) => t.stop());
        localCameraStreamRef.current = null;
      }

      const targetFacing = facingOverride ?? cameraFacing;
      const videoConstraint: MediaTrackConstraints | boolean = explicitDeviceId
        ? {
            deviceId: { exact: explicitDeviceId },
            width: { ideal: 1920, max: 3840 },
            height: { ideal: 1080, max: 2160 },
            frameRate: { ideal: 60, max: 60 },
          }
        : {
            facingMode: targetFacing,
            width: { ideal: 1920, max: 3840 },
            height: { ideal: 1080, max: 2160 },
            frameRate: { ideal: 60, max: 60 },
          };

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: videoConstraint,
        });
        localCameraStreamRef.current = stream;
        setCamEnabled(stream.getVideoTracks().length > 0);
        setMicEnabled(stream.getAudioTracks().length > 0);
        await refreshCameraDevices();
        attachStudioPreview();
        await pushTracksToAllViewers();
        return true;
      } catch {
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          });
          localCameraStreamRef.current = audioOnly;
          setCamEnabled(false);
          setMicEnabled(true);
          setStudioNotice('Camera unavailable — microphone preview is active.');
          attachStudioPreview();
          await pushTracksToAllViewers();
          return true;
        } catch {
          setStudioNotice('Allow camera/microphone permissions to stream from this device.');
          return false;
        }
      }
    },
    [attachStudioPreview, cameraFacing, pushTracksToAllViewers, refreshCameraDevices],
  );

  // Acquire screen capture for 30 / 60 / 120 / 250 FPS streaming (Mobile + Desktop)
  const startScreenSource = useCallback(
    async (fps: ScreenShareFps) => {
      setStudioNotice(null);
      try {
        const screenStream = await startDisplayCaptureWithFps(fps, true);
        if (localScreenStreamRef.current) {
          localScreenStreamRef.current.getTracks().forEach((t) => t.stop());
        }
        localScreenStreamRef.current = screenStream;

        // Also ensure mic track exists if user wants commentary while sharing screen
        if (!localCameraStreamRef.current?.getAudioTracks().length) {
          try {
            const micStream = await navigator.mediaDevices.getUserMedia({
              audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
            });
            localCameraStreamRef.current = micStream;
          } catch {
            // Mic optional when system/tab audio is captured
          }
        }

        const vTrack = screenStream.getVideoTracks()[0];
        if (vTrack) {
          const initialTrackDims = readTrackDimensions(vTrack);
          if (initialTrackDims) {
            setStudioDimensions(initialTrackDims);
            broadcastHostVideoMeta(initialTrackDims);
          }
          vTrack.onended = () => {
            setStudioNotice('Screen share ended. Select Screen Share again or switch source.');
          };
        }

        attachStudioPreview();
        await pushTracksToAllViewers();
        return true;
      } catch (err) {
        if (err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'AbortError')) {
          return false;
        }
        setStudioNotice(
          err instanceof Error ? err.message : 'Screen capture is unavailable in this browser.',
        );
        return false;
      }
    },
    [attachStudioPreview, broadcastHostVideoMeta, pushTracksToAllViewers],
  );

  // Open SSE bridge for OBS Studio WHIP ingest
  const connectObsStudioBridge = useCallback(
    (code: string, streamKey: string) => {
      stopObsBridge();
      setObsWaitingStatus('ready');

      const sseUrl = `/api/livestream/studio-events/${encodeURIComponent(code)}?key=${encodeURIComponent(streamKey)}`;
      const es = new EventSource(sseUrl);
      obsEventSourceRef.current = es;

      es.addEventListener('obs-offer', (event) => {
        void (async () => {
          try {
            const data = JSON.parse((event as MessageEvent).data) as {
              offerId: string;
              sdp: string;
            };
            if (!data?.offerId || !data?.sdp) return;

            if (obsPeerConnRef.current) {
              try {
                obsPeerConnRef.current.close();
              } catch {
                // Ignore
              }
            }
            if (obsInboundStreamRef.current) {
              obsInboundStreamRef.current.getTracks().forEach((t) => t.stop());
            }

            const inbound = new MediaStream();
            obsInboundStreamRef.current = inbound;

            const pc = new RTCPeerConnection(RTC_CONFIG);
            obsPeerConnRef.current = pc;

            pc.ontrack = (trackEvent) => {
              if (!inbound.getTracks().some((t) => t.id === trackEvent.track.id)) {
                inbound.addTrack(trackEvent.track);
              }
              setObsConnected(true);
              setObsWaitingStatus('connected');
              setStudioNotice(null);
              attachStudioPreview();
              void pushTracksToAllViewers();
            };

            pc.onconnectionstatechange = () => {
              if (pc.connectionState === 'connected') {
                setObsConnected(true);
                setObsWaitingStatus('connected');
                attachStudioPreview();
                void pushTracksToAllViewers();
              } else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
                setObsConnected(false);
                setObsWaitingStatus('disconnected');
              }
            };

            await pc.setRemoteDescription({ type: 'offer', sdp: data.sdp });
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);

            // Wait briefly for ICE candidates to gather so OBS receives complete SDP answer
            await new Promise<void>((resolve) => {
              if (pc.iceGatheringState === 'complete') {
                resolve();
                return;
              }
              const timeoutId = window.setTimeout(resolve, 1600);
              const handleGather = () => {
                if (pc.iceGatheringState === 'complete') {
                  window.clearTimeout(timeoutId);
                  pc.removeEventListener('icegatheringstatechange', handleGather);
                  resolve();
                }
              };
              pc.addEventListener('icegatheringstatechange', handleGather);
            });

            const finalSdp = pc.localDescription?.sdp || answer.sdp || '';
            const submitted = await submitWhipAnswer(code, streamKey, data.offerId, finalSdp);
            if (!submitted) {
              setStudioNotice('OBS WHIP handshake expired. Click Start Streaming in OBS again.');
            }
          } catch {
            setStudioNotice('Failed to negotiate OBS WHIP WebRTC connection.');
          }
        })();
      });

      es.addEventListener('obs-trickle', (event) => {
        try {
          const data = JSON.parse((event as MessageEvent).data) as { sdpFrag?: string };
          const pc = obsPeerConnRef.current;
          if (!pc || !data?.sdpFrag) return;
          const lines = data.sdpFrag
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter((line) => line.startsWith('a=candidate:'));
          for (const line of lines) {
            const candidate = line.slice(2);
            void pc.addIceCandidate({ candidate, sdpMid: '0', sdpMLineIndex: 0 }).catch(() => {});
          }
        } catch {
          // Ignore malformed trickle
        }
      });

      es.addEventListener('obs-stopped', () => {
        setObsConnected(false);
        setObsWaitingStatus('disconnected');
        if (obsInboundStreamRef.current) {
          obsInboundStreamRef.current.getTracks().forEach((t) => t.stop());
          obsInboundStreamRef.current = null;
        }
        attachStudioPreview();
      });

      es.onerror = () => {
        setStudioNotice('OBS studio listener reconnecting...');
      };
    },
    [attachStudioPreview, pushTracksToAllViewers, stopObsBridge],
  );

  // Open broadcast WebRTC room channel as Host
  const openHostLiveRoomChannel = useCallback(
    (streamRecord: LiveStreamRecord, streamKey: string) => {
      closeRoomChannelAndPeers();
      setChatMessages([]);

      const channel = supabase.channel(`onewall-live-room:${streamRecord.code}`, {
        config: { presence: { key: user.id } },
      });
      liveRoomChannelRef.current = channel;

      const createOfferForViewer = async (viewerId: string) => {
        if (!viewerId || viewerId === user.id) return;
        let existing = viewerPeersRef.current.get(viewerId);
        if (existing) {
          if (existing.pc.connectionState === 'connected' || existing.pc.connectionState === 'connecting') {
            return;
          }
          try {
            existing.pc.close();
          } catch {
            // Ignore
          }
          viewerPeersRef.current.delete(viewerId);
        }

        const pc = new RTCPeerConnection(RTC_CONFIG);
        const { audioTrack, videoTrack } = getActiveStudioTracks();
        const audioT = pc.addTransceiver(audioTrack || 'audio', { direction: 'sendonly' });
        const videoT = pc.addTransceiver(videoTrack || 'video', { direction: 'sendonly' });
        preferHighResVideoCodecs(videoT);

        const initialQualityState: AdaptiveQualityState = {
          tierIndex: 0,
          congestionStreak: 0,
          healthyStreak: 0,
        };

        if (videoTrack) {
          const dims = readVideoElementDimensions(studioPreviewVideoRef.current, videoTrack);
          await applyAdaptiveSenderEncoding(videoT.sender, {
            fps: studioFpsRef.current,
            tierIndex: 0,
            sourceWidth: dims?.width,
            sourceHeight: dims?.height,
            isScreenShare: studioSourceRef.current === 'screen',
          });
          if (dims) broadcastHostVideoMeta(dims);
        }

        existing = {
          pc,
          audioSender: audioT.sender,
          videoSender: videoT.sender,
          qualityState: initialQualityState,
        };
        viewerPeersRef.current.set(viewerId, existing);

        pc.onicecandidate = (ev) => {
          if (ev.candidate) {
            void channel.send({
              type: 'broadcast',
              event: 'live-signal',
              payload: {
                type: 'ice-candidate',
                from: user.id,
                to: viewerId,
                candidate: ev.candidate.toJSON(),
              } satisfies LiveSignalPayload,
            });
          }
        };

        pc.onconnectionstatechange = () => {
          if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
            viewerPeersRef.current.delete(viewerId);
          }
        };

        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          void channel.send({
            type: 'broadcast',
            event: 'live-signal',
            payload: {
              type: 'offer',
              from: user.id,
              to: viewerId,
              sdp: offer,
            } satisfies LiveSignalPayload,
          });
        } catch {
          // Ignore offer error
        }
      };

      channel
        .on('presence', { event: 'sync' }, () => {
          const state = channel.presenceState<LiveViewerPresence>();
          const viewers: LiveViewerPresence[] = [];
          for (const entries of Object.values(state)) {
            if (Array.isArray(entries) && entries.length > 0 && entries[0].role === 'viewer') {
              viewers.push(entries[0]);
            }
          }
          setRoomViewers(viewers);
          void updateLiveStreamSession(streamRecord.code, streamKey, {
            viewer_count: viewers.length,
            is_live: true,
          }).then((updated) => {
            if (updated && lobbyChannelRef.current) {
              setActiveStudioStream(updated);
              void lobbyChannelRef.current.send({
                type: 'broadcast',
                event: 'live-updated',
                payload: { stream: updated },
              });
            }
          });
        })
        .on('broadcast', { event: 'live-signal' }, async ({ payload }) => {
          const signal = payload as LiveSignalPayload;
          if (!signal) return;

          if (signal.type === 'chat') {
            setChatMessages((prev) => [
              ...prev.filter((m) => m.id !== signal.message.id).slice(-80),
              signal.message,
            ]);
            return;
          }
          if (signal.type === 'reaction') {
            triggerReactionBurst(signal.burst);
            return;
          }
          if (signal.type === 'viewer-join') {
            await createOfferForViewer(signal.from);
            return;
          }
          if (
            signal.type === 'stream-ended' ||
            signal.type === 'video-meta' ||
            signal.to !== user.id
          ) {
            return;
          }
          const entry = viewerPeersRef.current.get(signal.from);
          if (!entry) return;
          try {
            if (signal.type === 'answer') {
              await entry.pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
            } else if (signal.type === 'ice-candidate') {
              await entry.pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
            }
          } catch {
            // Ignore signaling race
          }
        })
        .subscribe(async (status) => {
          if (status === 'SUBSCRIBED') {
            await channel.track({
              user_id: user.id,
              display_name: displayName,
              avatar_url: avatarUrl ?? '',
              is_owner: isOwner,
              is_developer: isDeveloper,
              is_verified: isVerified,
              role: 'host',
              joined_at: new Date().toISOString(),
            } satisfies LiveViewerPresence);

            if (lobbyChannelRef.current) {
              void lobbyChannelRef.current.track({ stream: streamRecord });
              void lobbyChannelRef.current.send({
                type: 'broadcast',
                event: 'live-updated',
                payload: { stream: streamRecord },
              });
            }
          }
        });
    },
    [
      avatarUrl,
      broadcastHostVideoMeta,
      closeRoomChannelAndPeers,
      displayName,
      getActiveStudioTracks,
      isDeveloper,
      isOwner,
      isVerified,
      triggerReactionBurst,
      user.id,
    ],
  );

  // Start / Go Live from Studio
  const handleStartLiveBroadcast = async () => {
    if (isPreparingBroadcast) return;
    setIsPreparingBroadcast(true);
    setStudioNotice(null);

    try {
      if (studioSource === 'camera' && !localCameraStreamRef.current) {
        const ok = await startCameraSource(selectedDeviceId || undefined);
        if (!ok) {
          setIsPreparingBroadcast(false);
          return;
        }
      }
      if (studioSource === 'screen' && !localScreenStreamRef.current) {
        const ok = await startScreenSource(studioFps);
        if (!ok) {
          setIsPreparingBroadcast(false);
          return;
        }
      }

      if (activeStudioStream && studioStreamKey) {
        const updated = await updateLiveStreamSession(activeStudioStream.code, studioStreamKey, {
          title: studioTitle.trim() || `${displayName}'s Live`,
          category: studioCategory,
          source_mode: studioSource,
          fps: studioFps,
          is_live: true,
        });
        const finalStream = updated || {
          ...activeStudioStream,
          title: studioTitle.trim() || `${displayName}'s Live`,
          category: studioCategory,
          source_mode: studioSource,
          fps: studioFps,
          is_live: true,
        };
        setActiveStudioStream(finalStream);
        setIsBroadcasting(true);
        openHostLiveRoomChannel(finalStream, studioStreamKey);
        onActiveStreamCodeChange?.(finalStream.code);
        return;
      }

      const created = await createLiveStreamSession({
        host_id: user.id,
        host_name: displayName,
        host_avatar: avatarUrl ?? '',
        host_is_owner: isOwner,
        host_is_developer: isDeveloper,
        host_is_verified: isVerified,
        title: studioTitle.trim() || `${displayName}'s Live`,
        category: studioCategory,
        source_mode: studioSource,
        fps: studioFps,
        is_live: true,
      });

      setActiveStudioStream(created.stream);
      setStudioStreamKey(created.streamKey);
      setStudioWhipUrl(created.whipUrl);
      setIsBroadcasting(true);
      if (studioSource === 'obs') {
        if (created.serverBacked === false) {
          setStudioNotice(
            'OBS WHIP ingest requires the Node live server. Use OBS Virtual Camera under Phone / Cam or Screen Share (up to 250 FPS).',
          );
        } else {
          connectObsStudioBridge(created.stream.code, created.streamKey);
        }
      }
      openHostLiveRoomChannel(created.stream, created.streamKey);
      onActiveStreamCodeChange?.(created.stream.code);
      void refreshStreamsList();
    } catch (err) {
      setStudioNotice(err instanceof Error ? err.message : 'Unable to go live right now.');
    } finally {
      setIsPreparingBroadcast(false);
    }
  };

  // Pre-provision OBS WHIP credentials when switching Studio into OBS mode
  const handleSelectStudioSource = async (mode: LiveStreamSourceMode) => {
    setStudioSource(mode);
    studioSourceRef.current = mode;
    setStudioNotice(null);

    if (mode === 'camera') {
      await startCameraSource(selectedDeviceId || undefined);
    } else if (mode === 'screen') {
      attachStudioPreview();
      if (isBroadcastingRef.current) {
        await startScreenSource(studioFpsRef.current);
      }
    } else if (mode === 'obs') {
      if (!activeStudioStreamRef.current || !studioStreamKeyRef.current) {
        try {
          const created = await createLiveStreamSession({
            host_id: user.id,
            host_name: displayName,
            host_avatar: avatarUrl ?? '',
            host_is_owner: isOwner,
            host_is_developer: isDeveloper,
            host_is_verified: isVerified,
            title: studioTitle.trim() || `${displayName}'s Live`,
            category: studioCategory,
            source_mode: 'obs',
            fps: studioFpsRef.current,
            is_live: true,
          });
          setActiveStudioStream(created.stream);
          setStudioStreamKey(created.streamKey);
          setStudioWhipUrl(created.whipUrl);
          setIsBroadcasting(true);
          if (created.serverBacked === false) {
            setStudioNotice(
              'OBS WHIP ingest requires the Node live server. You can use OBS Virtual Camera under Phone / Cam or Screen Share.',
            );
          } else {
            connectObsStudioBridge(created.stream.code, created.streamKey);
          }
          openHostLiveRoomChannel(created.stream, created.streamKey);
          onActiveStreamCodeChange?.(created.stream.code);
        } catch (err) {
          setStudioNotice(err instanceof Error ? err.message : 'Could not create OBS studio session.');
        }
      } else {
        connectObsStudioBridge(activeStudioStreamRef.current.code, studioStreamKeyRef.current);
        void updateLiveStreamSession(activeStudioStreamRef.current.code, studioStreamKeyRef.current, {
          source_mode: 'obs',
        });
      }
    }
  };

  const handleOpenStudio = async () => {
    closeRoomChannelAndPeers();
    setWatchedCode(null);
    setWatchedStream(null);
    onActiveStreamCodeChange?.(null);
    setViewMode('studio');
    if (studioSource === 'camera') {
      await startCameraSource(selectedDeviceId || undefined);
    }
  };

  // Join Watch Stage (by stream card click, manual code/link input, or direct shared URL)
  const openWatchStream = useCallback(
    async (rawCode: string, fallbackStream?: LiveStreamRecord | null) => {
      const code = extractLiveCodeFromInput(rawCode);
      if (!code) return;

      closeRoomChannelAndPeers();
      setViewMode('watch');
      setWatchedCode(code);
      onActiveStreamCodeChange?.(code);
      setIsLoadingWatch(true);
      setWatchStatus('connecting');
      setChatMessages([]);
      setViewerAutoplayBlocked(false);

      const serverStream =
        (await fetchLiveStreamByCode(code)) ||
        fallbackStream ||
        streamsRef.current.find((s) => s.code === code) ||
        lobbyPresenceStreamsRef.current.find((s) => s.code === code) ||
        null;
      if (serverStream) {
        setWatchedStream(serverStream);
        if (!serverStream.is_live) {
          setWatchStatus('ended');
        }
      } else {
        setWatchedStream(null);
      }
      setIsLoadingWatch(false);

      const channel = supabase.channel(`onewall-live-room:${code}`, {
        config: { presence: { key: user.id } },
      });
      liveRoomChannelRef.current = channel;

      const requestStreamFromHost = () => {
        void channel.send({
          type: 'broadcast',
          event: 'live-signal',
          payload: {
            type: 'viewer-join',
            from: user.id,
          } satisfies LiveSignalPayload,
        });
      };

      channel
        .on('presence', { event: 'sync' }, () => {
          const state = channel.presenceState<LiveViewerPresence>();
          let hostEntry: LiveViewerPresence | null = null;
          const viewers: LiveViewerPresence[] = [];
          for (const entries of Object.values(state)) {
            if (!Array.isArray(entries) || entries.length === 0) continue;
            const entry = entries[0];
            if (entry.role === 'host') hostEntry = entry;
            else viewers.push(entry);
          }
          setRoomViewers(viewers);

          if (hostEntry) {
            setWatchedStream((prev) =>
              prev ?? {
                id: code,
                code,
                host_id: hostEntry.user_id,
                host_name: hostEntry.display_name,
                host_avatar: hostEntry.avatar_url,
                host_is_owner: hostEntry.is_owner,
                host_is_developer: hostEntry.is_developer,
                host_is_verified: hostEntry.is_verified,
                title: `${hostEntry.display_name} Live`,
                category: 'Just Chatting',
                source_mode: 'camera',
                fps: 60,
                is_live: true,
                obs_connected: false,
                viewer_count: viewers.length,
                started_at: hostEntry.joined_at,
                updated_at: new Date().toISOString(),
                ended_at: null,
              },
            );
            if (!watchHostPeerRef.current) {
              requestStreamFromHost();
            }
          } else if (!serverStream) {
            setWatchStatus((cur) => (cur === 'live' ? 'ended' : 'not-found'));
          }
        })
        .on('broadcast', { event: 'live-signal' }, async ({ payload }) => {
          const signal = payload as LiveSignalPayload;
          if (!signal) return;

          if (signal.type === 'chat') {
            setChatMessages((prev) => [
              ...prev.filter((m) => m.id !== signal.message.id).slice(-80),
              signal.message,
            ]);
            return;
          }
          if (signal.type === 'reaction') {
            triggerReactionBurst(signal.burst);
            return;
          }
          if (signal.type === 'video-meta') {
            if (signal.meta.adaptiveTierLabel) {
              setWatchAdaptiveLabel(signal.meta.adaptiveTierLabel);
            }
            if (
              signal.meta.rotationDeg === 0 ||
              signal.meta.rotationDeg === 90 ||
              signal.meta.rotationDeg === 180 ||
              signal.meta.rotationDeg === 270
            ) {
              setWatchHostRotation(signal.meta.rotationDeg);
            }
            const parsed = classifyVideoDimensions(
              signal.meta.width,
              signal.meta.height,
              signal.meta.fps ?? null,
            );
            if (parsed) {
              setWatchDimensions((prev) => {
                const vid = watchVideoRef.current;
                if (vid && vid.videoWidth > 0 && vid.videoHeight > 0) {
                  return (
                    classifyVideoDimensions(vid.videoWidth, vid.videoHeight, signal.meta.fps ?? null) ??
                    parsed
                  );
                }
                return prev ?? parsed;
              });
            }
            return;
          }
          if (signal.type === 'stream-ended') {
            setWatchStatus('ended');
            setWatchedStream((prev) =>
              prev ? { ...prev, is_live: false, ended_at: new Date().toISOString() } : prev,
            );
            return;
          }
          if (signal.type === 'viewer-join' || signal.to !== user.id) return;

          try {
            if (signal.type === 'offer') {
              if (watchHostPeerRef.current) {
                try {
                  watchHostPeerRef.current.pc.close();
                } catch {
                  // Ignore
                }
              }
              const pc = new RTCPeerConnection(RTC_CONFIG);
              const inbound = new MediaStream();
              remoteWatchStreamRef.current = inbound;
              const entry = {
                pc,
                hostId: signal.from,
                pendingIce: [] as RTCIceCandidateInit[],
              };
              watchHostPeerRef.current = entry;

              pc.ontrack = (trackEv) => {
                if (!inbound.getTracks().some((t) => t.id === trackEv.track.id)) {
                  inbound.addTrack(trackEv.track);
                }
                const vidEl = watchVideoRef.current;
                if (vidEl) {
                  if (vidEl.srcObject !== inbound) {
                    vidEl.srcObject = inbound;
                  }
                  vidEl.muted = viewerMuted;
                  void vidEl.play().catch(() => {
                    setViewerAutoplayBlocked(true);
                  });
                }
                setWatchStatus('live');
                window.setTimeout(() => syncWatchDimensions(), 100);
              };

              pc.onicecandidate = (iceEv) => {
                if (iceEv.candidate) {
                  void channel.send({
                    type: 'broadcast',
                    event: 'live-signal',
                    payload: {
                      type: 'ice-candidate',
                      from: user.id,
                      to: signal.from,
                      candidate: iceEv.candidate.toJSON(),
                    } satisfies LiveSignalPayload,
                  });
                }
              };

              await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
              for (const queued of entry.pendingIce) {
                await pc.addIceCandidate(new RTCIceCandidate(queued));
              }
              entry.pendingIce = [];
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              void channel.send({
                type: 'broadcast',
                event: 'live-signal',
                payload: {
                  type: 'answer',
                  from: user.id,
                  to: signal.from,
                  sdp: answer,
                } satisfies LiveSignalPayload,
              });
            } else if (signal.type === 'ice-candidate' && watchHostPeerRef.current) {
              const entry = watchHostPeerRef.current;
              if (entry.pc.remoteDescription) {
                await entry.pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
              } else {
                entry.pendingIce.push(signal.candidate);
              }
            }
          } catch {
            // Ignore transient negotiation race
          }
        })
        .subscribe(async (status) => {
          if (status === 'SUBSCRIBED') {
            await channel.track({
              user_id: user.id,
              display_name: displayName,
              avatar_url: avatarUrl ?? '',
              is_owner: isOwner,
              is_developer: isDeveloper,
              is_verified: isVerified,
              role: 'viewer',
              joined_at: new Date().toISOString(),
            } satisfies LiveViewerPresence);
            requestStreamFromHost();
          }
        });
    },
    [
      avatarUrl,
      closeRoomChannelAndPeers,
      displayName,
      isDeveloper,
      isOwner,
      isVerified,
      onActiveStreamCodeChange,
      syncWatchDimensions,
      triggerReactionBurst,
      user.id,
      viewerMuted,
    ],
  );

  // Sync direct deep links (e.g. /live/LIVE-XXXXXX or /u/4/apps/live/LIVE-XXXXXX)
  useEffect(() => {
    if (!initialStreamCode) {
      handledInitialCodeRef.current = null;
      return;
    }
    const clean = extractLiveCodeFromInput(initialStreamCode);
    if (!clean || handledInitialCodeRef.current === clean) return;
    if (isBroadcastingRef.current && activeStudioStreamRef.current?.code === clean) return;
    handledInitialCodeRef.current = clean;
    void openWatchStream(clean);
  }, [initialStreamCode, openWatchStream]);

  useEffect(() => {
    const vidEl = watchVideoRef.current;
    if (vidEl) {
      vidEl.muted = viewerMuted;
    }
  }, [viewerMuted]);

  const handleLeaveWatch = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
    setIsPlayerFullscreen(false);
    closeRoomChannelAndPeers();
    setWatchedCode(null);
    setWatchedStream(null);
    setViewMode('lobby');
    onActiveStreamCodeChange?.(null);
    void refreshStreamsList();
  };

  const toggleWatchFullscreen = () => {
    const next = !isPlayerFullscreen;
    setIsPlayerFullscreen(next);
    if (next) {
      const target = watchStageRef.current;
      if (target?.requestFullscreen) {
        void target.requestFullscreen().catch(() => {});
      }
    } else if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
  };

  const toggleStudioFullscreen = () => {
    const next = !isStudioFullscreen;
    setIsStudioFullscreen(next);
    if (next) {
      const target = studioStageRef.current;
      if (target?.requestFullscreen) {
        void target.requestFullscreen().catch(() => {});
      }
    } else if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
  };

  const handleToggleCamera = async () => {
    const next = !camEnabled;
    if (localCameraStreamRef.current) {
      localCameraStreamRef.current.getVideoTracks().forEach((t) => {
        t.enabled = next;
      });
    }
    setCamEnabled(next);
    camEnabledRef.current = next;
    attachStudioPreview();
    await pushTracksToAllViewers();
  };

  const handleToggleMic = async () => {
    const next = !micEnabled;
    if (localCameraStreamRef.current) {
      localCameraStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = next;
      });
    }
    setMicEnabled(next);
    micEnabledRef.current = next;
    await pushTracksToAllViewers();
  };

  const handleFlipCamera = async () => {
    const nextFacing = cameraFacing === 'user' ? 'environment' : 'user';
    setCameraFacing(nextFacing);
    setSelectedDeviceId('');
    await startCameraSource(undefined, nextFacing);
  };

  const handleSelectFps = async (fps: ScreenShareFps) => {
    setStudioFps(fps);
    studioFpsRef.current = fps;
    if (studioSource === 'screen' && localScreenStreamRef.current) {
      const senders = Array.from(viewerPeersRef.current.values()).map((e) => e.videoSender);
      await applyScreenFpsConstraints(localScreenStreamRef.current, fps, senders, 0);
      syncStudioDimensions();
    }
    if (activeStudioStream && studioStreamKey) {
      void updateLiveStreamSession(activeStudioStream.code, studioStreamKey, { fps });
    }
  };

  const handleSendChat = (e?: React.FormEvent) => {
    e?.preventDefault();
    const clean = chatDraft.trim();
    const code = activeStudioStream?.code || watchedCode;
    if (!clean || !code || !liveRoomChannelRef.current) return;

    const msg: LiveChatMessage = {
      id: `lchat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      stream_code: code,
      user_id: user.id,
      author_name: displayName,
      author_avatar: avatarUrl ?? '',
      author_is_owner: isOwner,
      author_is_developer: isDeveloper,
      author_is_verified: isVerified,
      body: clean,
      created_at: new Date().toISOString(),
    };
    setChatDraft('');
    setChatMessages((prev) => [...prev.slice(-80), msg]);
    void liveRoomChannelRef.current.send({
      type: 'broadcast',
      event: 'live-signal',
      payload: { type: 'chat', message: msg } satisfies LiveSignalPayload,
    });
  };

  const handleSendReaction = (emoji: string) => {
    if (!liveRoomChannelRef.current) return;
    const burst: LiveReactionBurst = {
      id: `lreact-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      emoji,
      user_id: user.id,
      author_name: displayName,
    };
    triggerReactionBurst(burst);
    void liveRoomChannelRef.current.send({
      type: 'broadcast',
      event: 'live-signal',
      payload: { type: 'reaction', burst } satisfies LiveSignalPayload,
    });
  };

  const copyText = (text: string, which: 'url' | 'key' | 'link' | 'watch') => {
    if (!text) return;
    void navigator.clipboard?.writeText(text);
    if (which === 'watch') {
      setCopiedWatchLink(true);
      window.setTimeout(() => setCopiedWatchLink(false), 1800);
    } else {
      setCopiedKeyField(which);
      window.setTimeout(() => setCopiedKeyField(null), 1800);
    }
  };

  const filteredStreams = useMemo(() => {
    if (sourceFilter === 'all') return streams;
    return streams.filter((s) => s.source_mode === sourceFilter);
  }, [sourceFilter, streams]);

  const activeWatchUrl = useMemo(() => {
    const code = activeStudioStream?.code || watchedCode;
    return code ? buildLiveWatchUrl(accountSlot, code) : '';
  }, [accountSlot, activeStudioStream?.code, watchedCode]);

  const obsVirtualCamera = useMemo(
    () => cameraDevices.find((d) => /obs/i.test(d.label || '')),
    [cameraDevices],
  );

  // ==========================
  // VIEW 1: GO LIVE STUDIO
  // ==========================
  if (viewMode === 'studio') {
    const liveViewerCount = roomViewers.length;
    const liveElapsed = activeStudioStream ? formatStreamDuration(activeStudioStream.started_at) : '00:00';

    return (
      <div className="h-full min-h-0 flex flex-col bg-[#0A070A] text-white overflow-y-auto">
        <div className="max-w-6xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-4">
          {/* Studio Top Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => {
                  if (isBroadcasting) {
                    void stopBroadcastCleanly().then(() => setViewMode('lobby'));
                  } else {
                    stopObsBridge();
                    stopLocalMediaSources();
                    setViewMode('lobby');
                  }
                }}
                className="min-h-[42px] px-3.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>{isBroadcasting ? 'End & Exit' : 'Back to Lobby'}</span>
              </button>
              <div className="min-w-0">
                <h1 className="text-lg sm:text-xl font-bold tracking-tight flex items-center gap-2">
                  <Radio className="w-5 h-5 text-rose-400 shrink-0" aria-hidden="true" />
                  <span className="truncate">ONEWALL Live Studio</span>
                </h1>
                <p className="text-xs text-white/65 truncate">
                  Go live from phone camera, desktop screen up to 250 FPS, or OBS Studio
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {isBroadcasting && activeStudioStream ? (
                <>
                  <span className="px-3 py-1.5 rounded-full bg-rose-600 text-white text-xs font-bold uppercase tracking-wide inline-flex items-center gap-1.5 tabular-nums">
                    LIVE · {liveElapsed}
                  </span>
                  <span className="px-3 py-1.5 rounded-full bg-white/10 border border-white/15 text-white text-xs font-semibold inline-flex items-center gap-1.5 tabular-nums">
                    <Eye className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                    {liveViewerCount} watching
                  </span>
                  <button
                    type="button"
                    onClick={() => void stopBroadcastCleanly()}
                    className="min-h-[40px] px-4 rounded-full bg-red-600 hover:bg-red-500 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    End Broadcast
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleStartLiveBroadcast()}
                  disabled={isPreparingBroadcast}
                  className="min-h-[44px] px-5 rounded-full bg-gradient-to-r from-[#881337] to-[#BE123C] hover:from-[#9F1239] hover:to-[#E11D48] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer shadow-lg shadow-rose-900/40 disabled:opacity-60 whitespace-nowrap"
                >
                  {isPreparingBroadcast ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Radio className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>{isPreparingBroadcast ? 'Starting...' : 'Go Live Now'}</span>
                </button>
              )}
            </div>
          </div>

          {studioNotice && (
            <div className="rounded-2xl bg-amber-500/15 border border-amber-400/35 px-4 py-2.5 text-xs text-amber-100 flex items-center justify-between gap-2">
              <span>{studioNotice}</span>
              <button
                type="button"
                onClick={() => setStudioNotice(null)}
                className="p-1 text-amber-200 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Left Stage + Controls */}
            <div className="lg:col-span-8 space-y-4">
              {/* Source Switcher */}
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    {
                      id: 'camera',
                      label: 'Phone / Cam',
                      sub: 'Front, rear or webcam',
                      icon: Camera,
                    },
                    {
                      id: 'screen',
                      label: '4K Screen Share',
                      sub: `4K · Up to 250 FPS (${studioFps})`,
                      icon: Monitor,
                    },
                    {
                      id: 'obs',
                      label: 'OBS Studio',
                      sub: 'WHIP & Virtual Cam',
                      icon: Terminal,
                    },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = studioSource === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => void handleSelectStudioSource(item.id)}
                      className={`min-h-[64px] p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-center gap-2.5 ${
                        active
                          ? 'bg-[#4C0519]/75 border-rose-400/70 text-white shadow-lg shadow-rose-950/30'
                          : 'bg-white/5 border-white/10 text-white/80 hover:bg-white/10'
                      }`}
                    >
                      <span
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          active ? 'bg-rose-500/30 text-rose-200' : 'bg-white/10 text-white/75'
                        }`}
                      >
                        <Icon className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-bold truncate">{item.label}</p>
                        <p className="text-[11px] text-white/60 truncate hidden sm:block">
                          {item.sub}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Dynamic Orientation & 4K Live Preview Player */}
              <div
                ref={studioStageRef}
                className={
                  isStudioFullscreen
                    ? 'fixed inset-0 z-[95] bg-black flex flex-col overflow-hidden'
                    : 'relative w-full rounded-2xl overflow-hidden bg-black border border-white/15 shadow-2xl flex flex-col'
                }
              >
                {/* Top Studio Telemetry Overlay */}
                <div className="absolute inset-x-0 top-0 z-20 p-3 bg-gradient-to-b from-black/85 via-black/40 to-transparent flex items-center justify-between gap-2 pointer-events-none">
                  <div className="flex items-center gap-1.5 flex-wrap pointer-events-auto">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wide ${
                        isBroadcasting ? 'bg-rose-600 text-white' : 'bg-white/15 text-white/90'
                      }`}
                    >
                      {isBroadcasting ? 'LIVE' : 'PREVIEW'}
                    </span>
                    {(() => {
                      const effStudioDims = getEffectiveVideoDimensions(
                        studioDimensions,
                        studioRotation,
                      );
                      return effStudioDims ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-[11px] font-mono text-white/95 inline-flex items-center gap-1.5">
                          <span className="text-emerald-300 font-bold">
                            {effStudioDims.tierLabel}
                          </span>
                          <span className="text-white/40">·</span>
                          <span>{formatOrientationLabel(effStudioDims.orientation)}</span>
                          <span className="text-white/40 hidden sm:inline">·</span>
                          <span className="hidden sm:inline text-white/75">
                            {effStudioDims.width}×{effStudioDims.height}
                          </span>
                          <span className="text-white/40">·</span>
                          <span>{effStudioDims.fps ?? studioFps} FPS</span>
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full bg-black/60 backdrop-blur-md border border-white/10 text-[11px] font-mono text-white/80">
                          4K Auto · {studioFps} FPS
                        </span>
                      );
                    })()}
                    {isBroadcasting && (
                      <span className="px-2.5 py-0.5 rounded-full bg-white/10 backdrop-blur-md text-[10px] font-semibold text-amber-200 hidden sm:inline-flex items-center gap-1">
                        <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
                        <span>{studioAdaptiveLabel}</span>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 pointer-events-auto shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const next = nextRotationStep(studioRotation);
                        setStudioRotation(next);
                        studioRotationRef.current = next;
                        if (studioDimensions) {
                          broadcastHostVideoMeta(studioDimensions, undefined, next);
                        }
                      }}
                      title={`Rotate preview (${studioRotation}°)`}
                      aria-label="Rotate preview"
                      className={`h-9 px-2.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                        studioRotation !== 0
                          ? 'bg-emerald-600/80 border-emerald-400 text-white'
                          : 'bg-black/60 hover:bg-white/25 border-white/15 text-white'
                      }`}
                    >
                      <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span className="hidden sm:inline">
                        {studioRotation === 0 ? 'Rotate' : `${studioRotation}°`}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={toggleStudioFullscreen}
                      title={isStudioFullscreen ? 'Exit Fullscreen' : 'Fullscreen Preview'}
                      aria-label={isStudioFullscreen ? 'Exit Fullscreen' : 'Fullscreen Preview'}
                      className="w-9 h-9 rounded-full bg-black/60 hover:bg-white/25 border border-white/15 text-white flex items-center justify-center cursor-pointer"
                    >
                      {isStudioFullscreen ? (
                        <Minimize2 className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Maximize2 className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Orientation-faithful Video Stage */}
                <div
                  ref={studioStageAreaRef}
                  className={
                    isStudioFullscreen
                      ? 'flex-1 min-h-0 w-full flex items-center justify-center relative overflow-hidden bg-black'
                      : 'relative w-full h-[300px] sm:h-[420px] lg:h-[480px] flex items-center justify-center overflow-hidden bg-black'
                  }
                >
                  {(() => {
                    const effStudioDims = getEffectiveVideoDimensions(
                      studioDimensions,
                      studioRotation,
                    );
                    const innerRotStyle = getRotatedVideoInnerStyle(
                      studioStageSize,
                      effStudioDims,
                      studioRotation,
                    );
                    return (
                      <div
                        style={computeFittedVideoStyle(studioStageSize, effStudioDims)}
                        className="relative flex items-center justify-center overflow-hidden bg-black"
                      >
                        <video
                          ref={studioPreviewVideoRef}
                          autoPlay
                          muted
                          playsInline
                          onLoadedMetadata={syncStudioDimensions}
                          onResize={syncStudioDimensions}
                          style={innerRotStyle}
                          className={`w-full h-full object-contain ${
                            studioSource === 'camera' && cameraFacing === 'user' && !selectedDeviceId
                              ? 'scale-x-[-1]'
                              : ''
                          }`}
                        />
                      </div>
                    );
                  })()}

                  {studioSource === 'obs' && !obsConnected && (
                    <div className="absolute inset-0 bg-gradient-to-br from-[#280712]/95 via-[#120C14]/95 to-black flex flex-col items-center justify-center p-6 text-center z-10">
                      <Terminal className="w-10 h-10 text-rose-300 mb-3" aria-hidden="true" />
                      <h2 className="text-base sm:text-lg font-bold text-white">
                        {obsWaitingStatus === 'disconnected'
                          ? 'OBS Disconnected'
                          : 'Waiting for OBS Studio Feed'}
                      </h2>
                      <p className="text-xs text-white/70 max-w-md mt-1">
                        Paste the WHIP Server URL and Bearer Token below into OBS Settings → Stream →
                        Service: WHIP, then click Start Streaming.
                      </p>
                      {obsVirtualCamera && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedDeviceId(obsVirtualCamera.deviceId);
                            void handleSelectStudioSource('camera').then(() =>
                              startCameraSource(obsVirtualCamera.deviceId),
                            );
                          }}
                          className="mt-4 min-h-[40px] px-4 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-semibold cursor-pointer"
                        >
                          Use OBS Virtual Camera Instead
                        </button>
                      )}
                    </div>
                  )}

                  {studioSource === 'screen' && !localScreenStreamRef.current && (
                    <div className="absolute inset-0 bg-gradient-to-br from-[#1C0B16] via-[#0F0C14] to-black flex flex-col items-center justify-center p-6 text-center z-10">
                      <Monitor className="w-10 h-10 text-emerald-300 mb-3" aria-hidden="true" />
                      <h2 className="text-base font-bold text-white">Share Your Screen Live in 4K</h2>
                      <p className="text-xs text-white/70 mt-1 max-w-sm">
                        Auto-detects portrait, landscape &amp; square displays up to 3840×2160 with
                        adaptive bitrate and {studioFps} FPS capture.
                      </p>
                      <button
                        type="button"
                        onClick={() => void startScreenSource(studioFps)}
                        className="mt-4 min-h-[42px] px-5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                      >
                        <Monitor className="w-4 h-4" aria-hidden="true" />
                        <span>Capture 4K Screen ({studioFps} FPS)</span>
                      </button>
                    </div>
                  )}

                  {/* Floating Reactions Overlay */}
                  <div className="pointer-events-none absolute right-4 bottom-16 z-20 flex flex-col items-end gap-1.5">
                    {floatingBursts.map((b) => (
                      <div
                        key={b.id}
                        className="px-2.5 py-1 rounded-full bg-black/55 backdrop-blur-md text-xs font-semibold text-white inline-flex items-center gap-1 animate-bounce"
                      >
                        <span>{b.emoji}</span>
                        <span className="text-[10px] text-white/75">{b.author_name}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Studio Media Control Overlay */}
                <div className="absolute inset-x-0 bottom-0 z-20 p-3 bg-gradient-to-t from-black/90 via-black/55 to-transparent flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => void handleToggleMic()}
                      className={`min-h-[38px] px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                        micEnabled
                          ? 'bg-white/15 hover:bg-white/25 text-white'
                          : 'bg-red-600 text-white'
                      }`}
                    >
                      {micEnabled ? (
                        <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <MicOff className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{micEnabled ? 'Mic On' : 'Mic Off'}</span>
                    </button>

                    {studioSource === 'camera' && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleToggleCamera()}
                          className={`min-h-[38px] px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                            camEnabled
                              ? 'bg-white/15 hover:bg-white/25 text-white'
                              : 'bg-white text-zinc-900'
                          }`}
                        >
                          {camEnabled ? (
                            <Video className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <VideoOff className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>{camEnabled ? 'Cam On' : 'Cam Off'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleFlipCamera()}
                          className="min-h-[38px] px-3 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <SwitchCamera className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Flip</span>
                        </button>
                      </>
                    )}

                    {studioSource === 'screen' && (
                      <button
                        type="button"
                        onClick={() => void startScreenSource(studioFps)}
                        className="min-h-[38px] px-3 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{localScreenStreamRef.current ? 'Change Screen' : 'Start Screen'}</span>
                      </button>
                    )}
                  </div>

                  {/* Screen FPS Selector */}
                  <div className="flex items-center gap-1 bg-black/65 backdrop-blur-md border border-white/15 rounded-full p-1">
                    <span className="px-2 text-[10px] font-mono text-white/70 hidden sm:inline">
                      FPS
                    </span>
                    {SCREEN_SHARE_FPS_OPTIONS.map((fpsVal) => (
                      <button
                        key={fpsVal}
                        type="button"
                        onClick={() => void handleSelectFps(fpsVal)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-mono font-bold cursor-pointer transition-colors tabular-nums ${
                          studioFps === fpsVal
                            ? 'bg-[#9F1239] text-white'
                            : 'text-white/75 hover:bg-white/15'
                        }`}
                      >
                        {fpsVal}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* OBS WHIP Configuration Panel */}
              {studioSource === 'obs' && (
                <div className="rounded-2xl bg-white/5 border border-white/12 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold text-white flex items-center gap-2">
                        <Terminal className="w-4 h-4 text-rose-300" aria-hidden="true" />
                        OBS Studio WHIP Setup
                      </h2>
                      <p className="text-xs text-white/65">
                        In OBS Studio 30+: Settings → Stream → Service: <strong>WHIP</strong>
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                        obsConnected
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                          : 'bg-white/10 text-white/75'
                      }`}
                    >
                      {obsConnected ? 'OBS Connected' : 'Ready for OBS'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="rounded-xl bg-black/45 border border-white/10 p-3 space-y-1.5">
                      <span className="text-[11px] font-semibold text-white/60">
                        WHIP Server URL
                      </span>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 min-w-0 text-xs font-mono text-rose-200 truncate">
                          {studioWhipUrl || 'Initializing...'}
                        </code>
                        <button
                          type="button"
                          onClick={() => copyText(studioWhipUrl, 'url')}
                          className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          {copiedKeyField === 'url' ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>{copiedKeyField === 'url' ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="rounded-xl bg-black/45 border border-white/10 p-3 space-y-1.5">
                      <span className="text-[11px] font-semibold text-white/60">
                        Bearer Token (Stream Key)
                      </span>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 min-w-0 text-xs font-mono text-amber-200 truncate">
                          {studioStreamKey || 'Initializing...'}
                        </code>
                        <button
                          type="button"
                          onClick={() => copyText(studioStreamKey, 'key')}
                          className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          {copiedKeyField === 'key' ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>{copiedKeyField === 'key' ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Camera Device Selector (Surfaces OBS Virtual Camera if available) */}
              {studioSource === 'camera' && cameraDevices.length > 0 && (
                <div className="rounded-2xl bg-white/5 border border-white/10 p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <label className="text-xs font-semibold text-white/80">
                    Camera Device {obsVirtualCamera ? '(OBS Virtual Camera detected)' : ''}
                  </label>
                  <select
                    value={selectedDeviceId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setSelectedDeviceId(id);
                      void startCameraSource(id || undefined);
                    }}
                    className="min-h-[38px] px-3 rounded-xl bg-black/50 border border-white/15 text-xs text-white focus:outline-none focus:border-rose-400"
                  >
                    <option value="">Default Device Camera</option>
                    {cameraDevices.map((dev, i) => (
                      <option key={dev.deviceId} value={dev.deviceId}>
                        {dev.label || `Camera ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Stream Details & Shareable Link Card */}
              <div className="rounded-2xl bg-white/5 border border-white/12 p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-white/65 mb-1">
                      Stream Title
                    </label>
                    <input
                      type="text"
                      value={studioTitle}
                      onChange={(e) => setStudioTitle(e.target.value)}
                      onBlur={() => {
                        if (activeStudioStream && studioStreamKey && studioTitle.trim()) {
                          void updateLiveStreamSession(activeStudioStream.code, studioStreamKey, {
                            title: studioTitle.trim(),
                          });
                        }
                      }}
                      placeholder="What are you streaming today?"
                      className="w-full min-h-[42px] px-3.5 rounded-xl bg-black/45 border border-white/15 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-rose-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-white/65 mb-1">
                      Category
                    </label>
                    <select
                      value={studioCategory}
                      onChange={(e) => {
                        const cat = e.target.value;
                        setStudioCategory(cat);
                        if (activeStudioStream && studioStreamKey) {
                          void updateLiveStreamSession(activeStudioStream.code, studioStreamKey, {
                            category: cat,
                          });
                        }
                      }}
                      className="w-full min-h-[42px] px-3 rounded-xl bg-black/45 border border-white/15 text-sm text-white focus:outline-none focus:border-rose-400"
                    >
                      {LIVE_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {activeStudioStream && (
                  <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <Link2 className="w-4 h-4 text-rose-300 shrink-0" aria-hidden="true" />
                      <span className="text-xs font-mono text-white/80 truncate">
                        {activeWatchUrl}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => copyText(activeWatchUrl, 'link')}
                        className="min-h-[36px] px-3 rounded-full bg-white/12 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedKeyField === 'link' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>{copiedKeyField === 'link' ? 'Link Copied' : 'Copy Link'}</span>
                      </button>
                      {onShareStreamToFeed && (
                        <button
                          type="button"
                          onClick={() => onShareStreamToFeed(activeStudioStream, activeWatchUrl)}
                          className="min-h-[36px] px-3 rounded-full bg-[#881337] hover:bg-[#9F1239] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Share to Feed</span>
                        </button>
                      )}
                      {onShareStreamToWorldChat && (
                        <button
                          type="button"
                          onClick={() =>
                            onShareStreamToWorldChat(activeStudioStream, activeWatchUrl)
                          }
                          className="min-h-[36px] px-3 rounded-full bg-white/12 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>World Chat</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Right Live Chat Panel */}
            <aside className="lg:col-span-4 rounded-2xl bg-white/5 border border-white/12 flex flex-col h-[420px] lg:h-[620px] overflow-hidden">
              <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <MessageCircle className="w-4 h-4 text-rose-300" aria-hidden="true" />
                  <h2 className="text-sm font-bold text-white">Live Stream Chat</h2>
                </div>
                <span className="text-[11px] font-mono text-white/65 tabular-nums">
                  {liveViewerCount} viewers
                </span>
              </div>

              <div ref={chatScrollRef} className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-2.5">
                {chatMessages.length === 0 ? (
                  <p className="text-xs text-white/50 text-center py-10">
                    {isBroadcasting
                      ? 'Chat messages from viewers will appear here live.'
                      : 'Click Go Live Now to start your stream and chat with viewers.'}
                  </p>
                ) : (
                  chatMessages.map((msg) => (
                    <div key={msg.id} className="text-xs leading-relaxed break-words">
                      <span className="font-bold text-rose-300 mr-1.5">{msg.author_name}:</span>
                      <span className="text-white/90">{msg.body}</span>
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={handleSendChat}
                className="p-3 border-t border-white/10 bg-black/30 flex items-center gap-2"
              >
                <input
                  type="text"
                  value={chatDraft}
                  onChange={(e) => setChatDraft(e.target.value)}
                  disabled={!isBroadcasting}
                  placeholder={isBroadcasting ? 'Say something to viewers...' : 'Go live to chat'}
                  className="flex-1 min-w-0 min-h-[40px] px-3.5 rounded-full bg-white/10 border border-white/10 text-xs text-white placeholder:text-white/40 focus:outline-none focus:border-rose-400 disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={!isBroadcasting || !chatDraft.trim()}
                  className="w-10 h-10 rounded-full bg-[#881337] hover:bg-[#9F1239] text-white flex items-center justify-center disabled:opacity-40 cursor-pointer shrink-0"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                </button>
              </form>
            </aside>
          </div>
        </div>
      </div>
    );
  }

  // ==========================
  // VIEW 2: FACEBOOK LIVE VIEWER STAGE
  // ==========================
  if (viewMode === 'watch' && watchedCode) {
    const isHostFollowing = watchedStream ? followingIds?.has(watchedStream.host_id) : false;
    const isOwnHost = watchedStream?.host_id === user.id;
    const liveViewerCount = Math.max(roomViewers.length, watchedStream?.viewer_count ?? 0);
    const liveDuration = watchedStream ? formatStreamDuration(watchedStream.started_at) : '00:00';
    const effectiveRotation: VideoRotationDeg = watchRotationOverride ?? watchHostRotation;
    const effectiveWatchDims = getEffectiveVideoDimensions(watchDimensions, effectiveRotation);
    const showAdaptiveNote = Boolean(
      watchAdaptiveLabel &&
        watchAdaptiveLabel.includes('Adaptive') &&
        effectiveWatchDims &&
        !watchAdaptiveLabel.includes(effectiveWatchDims.tierLabel),
    );
    const watchInnerRotatedStyle = getRotatedVideoInnerStyle(
      watchStageSize,
      effectiveWatchDims,
      effectiveRotation,
    );

    const handleCycleWatchRotation = () => {
      const next = nextRotationStep(effectiveRotation);
      setWatchRotationOverride(next);
    };

    return (
      <div
        ref={watchContainerRef}
        className={
          isPlayerFullscreen
            ? 'fixed inset-0 z-[95] bg-black text-white flex flex-col overflow-hidden'
            : 'fixed inset-0 z-[85] bg-[#09070B] text-white flex flex-col lg:flex-row overflow-hidden'
        }
      >
        {/* Main Facebook Live Video Stage (Fullscreen target) */}
        <div
          ref={watchStageRef}
          className="relative flex-1 min-w-0 min-h-0 flex flex-col bg-black overflow-hidden"
        >
          {/* Facebook Live Top Header Bar: structured cleanly on desktop non-fullscreen, floating overlay on mobile/fullscreen */}
          <header
            className={
              isPlayerFullscreen
                ? 'absolute inset-x-0 top-0 z-30 pt-[max(0.65rem,env(safe-area-inset-top))] px-3 sm:px-4 pb-6 bg-gradient-to-b from-black/85 via-black/45 to-transparent flex flex-wrap items-center justify-between gap-2 pointer-events-none'
                : 'absolute inset-x-0 top-0 lg:static z-30 pt-[max(0.65rem,env(safe-area-inset-top))] lg:pt-2.5 px-3 sm:px-4 pb-6 lg:pb-2.5 bg-gradient-to-b from-black/85 via-black/45 to-transparent lg:bg-none lg:bg-[#0D0B10] lg:border-b lg:border-white/10 flex flex-wrap items-center justify-between gap-2 pointer-events-none lg:pointer-events-auto shrink-0'
            }
          >
            {/* Left: Back + Host Avatar, Name, Follow */}
            <div className="flex items-center gap-2 min-w-0 max-w-full pointer-events-auto">
              <button
                type="button"
                onClick={handleLeaveWatch}
                title="Exit live stream"
                aria-label="Exit live stream"
                className="w-10 h-10 rounded-full bg-black/55 lg:bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/15 text-white flex items-center justify-center cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              </button>

              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 min-w-0 max-w-[calc(100%-3rem)] sm:max-w-none bg-black/45 lg:bg-white/5 backdrop-blur-md border border-white/10 rounded-2xl sm:rounded-full pl-1.5 pr-2.5 py-1.5 sm:py-1">
                <button
                  type="button"
                  onClick={() => watchedStream && onOpenProfile(watchedStream.host_id)}
                  className="shrink-0 cursor-pointer"
                >
                  {watchedStream?.host_avatar ? (
                    <img
                      src={watchedStream.host_avatar}
                      alt={watchedStream.host_name}
                      referrerPolicy="no-referrer"
                      className="w-8 h-8 rounded-full object-cover ring-2 ring-rose-500"
                    />
                  ) : (
                    <span className="w-8 h-8 rounded-full bg-gradient-to-br from-[#580B1F] to-[#9F1239] text-white text-xs font-bold flex items-center justify-center ring-2 ring-rose-500">
                      {getInitials(watchedStream?.host_name || 'Live')}
                    </span>
                  )}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1 flex-wrap min-w-0">
                    <span className="text-xs font-bold text-white break-words leading-tight max-w-[180px] sm:max-w-[260px]">
                      {watchedStream?.host_name || 'ONEWALL Creator'}
                    </span>
                    {watchedStream && (
                      <UserBadges
                        isOwner={watchedStream.host_is_owner}
                        isDeveloper={
                          Boolean(watchedStream.host_is_developer) ||
                          Boolean(membersMap[watchedStream.host_id]?.is_developer) ||
                          developerUserIds.includes(watchedStream.host_id)
                        }
                        isVerified={watchedStream.host_is_verified}
                        compact
                      />
                    )}
                  </div>
                  <p className="text-[10px] text-white/75 break-words leading-tight max-w-[200px] sm:max-w-[260px]">
                    {watchedStream?.title || `Stream ${watchedCode}`}
                  </p>
                </div>

                {watchedStream && !isOwnHost && onFollowHost && (
                  <button
                    type="button"
                    onClick={() => onFollowHost(watchedStream.host_id)}
                    className={`ml-1 min-h-[30px] px-3 rounded-full text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer shrink-0 ${
                      isHostFollowing
                        ? 'bg-white/20 text-white'
                        : 'bg-rose-600 hover:bg-rose-500 text-white'
                    }`}
                  >
                    <span>{isHostFollowing ? 'Following' : 'Follow'}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Right: LIVE Pill + Viewers + Resolution/Orientation + Rotate + Fullscreen */}
            <div className="flex items-center gap-1.5 flex-wrap justify-end pointer-events-auto shrink-0">
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wide inline-flex items-center gap-1.5 tabular-nums ${
                  watchStatus === 'live'
                    ? 'bg-rose-600 text-white shadow-sm'
                    : 'bg-zinc-700 text-white/80'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                <span>
                  {watchStatus === 'live' ? `LIVE · ${liveDuration}` : watchStatus.toUpperCase()}
                </span>
              </span>

              <span className="px-2.5 py-1 rounded-full bg-black/55 lg:bg-white/10 backdrop-blur-md border border-white/15 text-xs font-mono text-white inline-flex items-center gap-1 tabular-nums">
                <Eye className="w-3.5 h-3.5 text-white/90" aria-hidden="true" />
                <span>{liveViewerCount}</span>
              </span>

              {effectiveWatchDims && (
                <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/55 lg:bg-white/10 backdrop-blur-md border border-white/15 text-[11px] font-mono text-emerald-300">
                  <span>{effectiveWatchDims.tierLabel}</span>
                  <span className="text-white/40">·</span>
                  <span className="text-white/90">
                    {formatOrientationLabel(effectiveWatchDims.orientation)}
                  </span>
                  {effectiveWatchDims.fps ? (
                    <>
                      <span className="text-white/40">·</span>
                      <span className="text-white/80">{effectiveWatchDims.fps} FPS</span>
                    </>
                  ) : null}
                  {showAdaptiveNote && (
                    <span className="text-amber-300 ml-1">({watchAdaptiveLabel})</span>
                  )}
                </span>
              )}

              <button
                type="button"
                onClick={handleCycleWatchRotation}
                title={`Rotate video (${effectiveRotation}°)`}
                aria-label="Rotate video"
                className={`w-9 h-9 rounded-full backdrop-blur-md border flex items-center justify-center cursor-pointer ${
                  effectiveRotation !== 0
                    ? 'bg-emerald-600/80 border-emerald-400 text-white'
                    : 'bg-black/55 lg:bg-white/10 hover:bg-white/20 border-white/15 text-white'
                }`}
              >
                <RotateCw className="w-4 h-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => copyText(activeWatchUrl, 'watch')}
                title="Copy stream link"
                aria-label="Copy stream link"
                className="w-9 h-9 rounded-full bg-black/55 lg:bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/15 text-white flex items-center justify-center cursor-pointer"
              >
                {copiedWatchLink ? (
                  <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                ) : (
                  <Copy className="w-4 h-4" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={toggleWatchFullscreen}
                title={isPlayerFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                aria-label={isPlayerFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                className="w-9 h-9 rounded-full bg-black/55 lg:bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/15 text-white flex items-center justify-center cursor-pointer"
              >
                {isPlayerFullscreen ? (
                  <Minimize2 className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Maximize2 className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </header>

          {/* Center Dynamic Aspect-Ratio Stage (Never crops; rotates cleanly when requested) */}
          <div
            ref={watchStageAreaRef}
            className="flex-1 min-h-0 w-full flex items-center justify-center relative overflow-hidden bg-black"
          >
            <div
              style={computeFittedVideoStyle(watchStageSize, effectiveWatchDims)}
              className="relative flex items-center justify-center overflow-hidden bg-black"
            >
              <video
                ref={watchVideoRef}
                autoPlay
                playsInline
                muted={viewerMuted}
                onLoadedMetadata={syncWatchDimensions}
                onResize={syncWatchDimensions}
                style={watchInnerRotatedStyle}
                className="w-full h-full object-contain bg-black"
              />
            </div>

            {watchStatus === 'connecting' && (
              <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center p-6 text-center z-10">
                <Loader2 className="w-8 h-8 text-rose-400 animate-spin mb-2.5" aria-hidden="true" />
                <p className="text-sm font-bold text-white">
                  {isLoadingWatch ? 'Loading stream...' : 'Connecting to live video feed...'}
                </p>
                <p className="text-xs text-white/60 mt-1">Room {watchedCode}</p>
              </div>
            )}

            {(watchStatus === 'ended' || watchStatus === 'not-found') && (
              <div className="absolute inset-0 bg-gradient-to-br from-[#210912] via-[#100D14] to-black flex flex-col items-center justify-center p-6 text-center z-10">
                <WifiOff className="w-10 h-10 text-rose-300 mb-3" aria-hidden="true" />
                <h2 className="text-lg font-bold text-white">
                  {watchStatus === 'ended' ? 'Broadcast Ended' : 'Livestream Offline'}
                </h2>
                <p className="text-xs text-white/70 mt-1 max-w-sm">
                  {watchStatus === 'ended'
                    ? 'This livestream has finished. Check back in the lobby for more live creators.'
                    : 'No active broadcaster was found on this link right now.'}
                </p>
                <div className="mt-4 flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void openWatchStream(watchedCode)}
                    className="min-h-[42px] px-4 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Retry</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleLeaveWatch}
                    className="min-h-[42px] px-4 rounded-full bg-[#881337] hover:bg-[#9F1239] text-white text-xs font-semibold cursor-pointer"
                  >
                    Back to Lobby
                  </button>
                </div>
              </div>
            )}

            {/* Floating Reactions */}
            <div className="pointer-events-none absolute right-4 bottom-24 lg:bottom-8 z-20 flex flex-col items-end gap-1.5">
              {floatingBursts.map((b) => (
                <div
                  key={b.id}
                  className="px-2.5 py-1 rounded-full bg-black/55 backdrop-blur-md text-xs font-semibold text-white inline-flex items-center gap-1 animate-bounce"
                >
                  <span>{b.emoji}</span>
                  <span className="text-[10px] text-white/75">{b.author_name}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Facebook Live Bottom Overlay: Mobile ALWAYS + Desktop when in Fullscreen */}
          <div
            className={`${
              isPlayerFullscreen ? 'flex' : 'flex lg:hidden'
            } absolute inset-x-0 bottom-0 z-30 flex-col justify-end bg-gradient-to-t from-black/95 via-black/65 to-transparent pt-10 px-3 sm:px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] gap-2.5 pointer-events-none`}
          >
            {/* Mobile Resolution / Orientation Pill */}
            {effectiveWatchDims && (
              <div className="flex sm:hidden items-center gap-1.5 pointer-events-auto">
                <span className="px-2.5 py-0.5 rounded-full bg-black/60 backdrop-blur-md border border-white/15 text-[10px] font-mono text-emerald-300">
                  {effectiveWatchDims.tierLabel} ·{' '}
                  {formatOrientationLabel(effectiveWatchDims.orientation)}
                  {effectiveWatchDims.fps ? ` · ${effectiveWatchDims.fps} FPS` : ''}
                  {effectiveRotation !== 0 ? ` · ${effectiveRotation}°` : ''}
                </span>
              </div>
            )}

            {/* Translucent Facebook Live Floating Comments */}
            {showOverlayChat && (
              <div
                ref={overlayChatScrollRef}
                className="pointer-events-auto max-h-[24dvh] sm:max-h-[210px] w-full max-w-md overflow-y-auto space-y-1.5 pr-1"
              >
                {chatMessages.slice(-12).map((msg) => (
                  <div
                    key={msg.id}
                    className="inline-flex items-start gap-2 max-w-full rounded-2xl bg-black/50 backdrop-blur-md border border-white/10 px-3 py-1.5 text-xs leading-snug"
                  >
                    {msg.author_avatar ? (
                      <img
                        src={msg.author_avatar}
                        alt={msg.author_name}
                        referrerPolicy="no-referrer"
                        className="w-5 h-5 rounded-full object-cover shrink-0 mt-0.5"
                      />
                    ) : (
                      <span className="w-5 h-5 rounded-full bg-rose-700 text-white text-[9px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                        {getInitials(msg.author_name)}
                      </span>
                    )}
                    <div className="min-w-0 break-words">
                      <span className="font-bold text-rose-300 mr-1.5">{msg.author_name}</span>
                      <span className="text-white/95">{msg.body}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Audio, Rotate, Chat-Overlay Toggle, PiP, Reactions & Fullscreen Row */}
            <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setViewerMuted((prev) => !prev)}
                  className="min-h-[40px] px-3 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {viewerMuted ? (
                    <VolumeX className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Volume2 className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>{viewerMuted ? 'Unmute' : 'Audio On'}</span>
                </button>

                {viewerAutoplayBlocked && (
                  <button
                    type="button"
                    onClick={() => {
                      if (watchVideoRef.current) {
                        watchVideoRef.current.muted = false;
                        setViewerMuted(false);
                        void watchVideoRef.current.play().catch(() => {});
                      }
                      setViewerAutoplayBlocked(false);
                    }}
                    className="min-h-[40px] px-3 rounded-full bg-amber-400 text-zinc-950 text-xs font-bold cursor-pointer"
                  >
                    Tap for Audio
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleCycleWatchRotation}
                  title="Rotate Screen"
                  className={`min-h-[40px] px-3 rounded-full backdrop-blur-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                    effectiveRotation !== 0
                      ? 'bg-emerald-600/85 text-white'
                      : 'bg-white/15 hover:bg-white/25 text-white'
                  }`}
                >
                  <RotateCw className="w-4 h-4" aria-hidden="true" />
                  <span className="hidden sm:inline">
                    {effectiveRotation === 0 ? 'Rotate' : `${effectiveRotation}°`}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowOverlayChat((prev) => !prev)}
                  title={showOverlayChat ? 'Hide Live Comments' : 'Show Live Comments'}
                  className="min-h-[40px] px-3 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {showOverlayChat ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <MessageSquare className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span className="hidden sm:inline">
                    {showOverlayChat ? 'Hide Chat' : 'Show Chat'}
                  </span>
                </button>

                {typeof document !== 'undefined' && 'pictureInPictureEnabled' in document && (
                  <button
                    type="button"
                    onClick={() => {
                      const vid = watchVideoRef.current;
                      if (!vid) return;
                      if (document.pictureInPictureElement) {
                        void document.exitPictureInPicture().catch(() => {});
                      } else {
                        void vid.requestPictureInPicture?.().catch(() => {});
                      }
                    }}
                    title="Picture in Picture"
                    aria-label="Picture in Picture"
                    className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md text-white flex items-center justify-center cursor-pointer"
                  >
                    <PictureInPicture2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={toggleWatchFullscreen}
                  title={isPlayerFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                  aria-label={isPlayerFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                  className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md text-white flex items-center justify-center cursor-pointer"
                >
                  {isPlayerFullscreen ? (
                    <Minimize2 className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Maximize2 className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>

              {/* Facebook Live Quick Reactions */}
              <div className="flex items-center gap-1 bg-black/50 backdrop-blur-md border border-white/15 rounded-full px-1.5 py-1">
                {REACTION_EMOJIS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => handleSendReaction(emoji)}
                    className="w-8 h-8 rounded-full hover:bg-white/15 text-sm flex items-center justify-center cursor-pointer transition-transform active:scale-125"
                    aria-label={`React ${emoji}`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </div>

            {/* Facebook Live Comment Bar */}
            <form
              onSubmit={handleSendChat}
              className="pointer-events-auto flex items-center gap-2 max-w-xl"
            >
              <input
                type="text"
                value={chatDraft}
                onChange={(e) => setChatDraft(e.target.value)}
                placeholder="Write a comment..."
                className="flex-1 min-w-0 min-h-[42px] px-4 rounded-full bg-white/15 backdrop-blur-md border border-white/15 text-xs text-white placeholder:text-white/60 focus:outline-none focus:border-rose-400"
              />
              <button
                type="submit"
                disabled={!chatDraft.trim()}
                aria-label="Send comment"
                className="w-10 h-10 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center disabled:opacity-40 cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>
          </div>

          {/* Desktop Theater Dedicated Bottom Control Bar (always visible, never overlaps video) */}
          {!isPlayerFullscreen && (
            <div className="hidden lg:flex shrink-0 z-20 px-4 py-2.5 bg-[#0D0B10] border-t border-white/10 items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setViewerMuted((prev) => !prev)}
                  className="min-h-[38px] px-3.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {viewerMuted ? (
                    <VolumeX className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Volume2 className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>{viewerMuted ? 'Unmute' : 'Audio On'}</span>
                </button>

                {viewerAutoplayBlocked && (
                  <button
                    type="button"
                    onClick={() => {
                      if (watchVideoRef.current) {
                        watchVideoRef.current.muted = false;
                        setViewerMuted(false);
                        void watchVideoRef.current.play().catch(() => {});
                      }
                      setViewerAutoplayBlocked(false);
                    }}
                    className="min-h-[38px] px-3.5 rounded-full bg-amber-400 text-zinc-950 text-xs font-bold cursor-pointer"
                  >
                    Tap to Play Audio
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleCycleWatchRotation}
                  title="Rotate video orientation"
                  className={`min-h-[38px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                    effectiveRotation !== 0
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white/10 hover:bg-white/20 text-white'
                  }`}
                >
                  <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {effectiveRotation === 0 ? 'Rotate Screen' : `Rotated ${effectiveRotation}°`}
                  </span>
                </button>

                {effectiveWatchDims && (
                  <span className="px-2.5 py-1 rounded-full bg-white/8 border border-white/10 text-[11px] font-mono text-white/85">
                    {effectiveWatchDims.width}×{effectiveWatchDims.height} ·{' '}
                    {formatOrientationLabel(effectiveWatchDims.orientation)}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                {typeof document !== 'undefined' && 'pictureInPictureEnabled' in document && (
                  <button
                    type="button"
                    onClick={() => {
                      const vid = watchVideoRef.current;
                      if (!vid) return;
                      if (document.pictureInPictureElement) {
                        void document.exitPictureInPicture().catch(() => {});
                      } else {
                        void vid.requestPictureInPicture?.().catch(() => {});
                      }
                    }}
                    title="Picture in Picture"
                    aria-label="Picture in Picture"
                    className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
                  >
                    <PictureInPicture2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={toggleWatchFullscreen}
                  title="Enter Facebook Live Fullscreen"
                  aria-label="Enter Fullscreen"
                  className="min-h-[38px] px-3.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Maximize2 className="w-4 h-4" aria-hidden="true" />
                  <span>Fullscreen</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Desktop Non-Fullscreen Facebook Live Right Comments & Info Sidebar */}
        {!isPlayerFullscreen && (
          <aside className="hidden lg:flex flex-col w-[340px] xl:w-[370px] shrink-0 border-l border-white/10 bg-[#121015] h-full min-h-0">
            {/* Stream Info Header */}
            <div className="p-4 border-b border-white/10 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h1 className="text-sm font-bold text-white leading-snug line-clamp-2">
                    {watchedStream?.title || `Stream ${watchedCode}`}
                  </h1>
                  <p className="text-xs text-white/65 mt-0.5">
                    {watchedStream ? formatLiveSourceLabel(watchedStream) : 'Live Stream'} ·{' '}
                    {watchedStream?.category || 'Live'}
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-white/8 border border-white/10 text-[11px] font-mono text-white/80 shrink-0 tabular-nums">
                  {liveViewerCount} watching
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-[11px] font-mono text-white/50">Room {watchedCode}</span>
                <div className="flex items-center gap-1 bg-white/6 border border-white/10 rounded-full px-1.5 py-0.5">
                  {REACTION_EMOJIS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => handleSendReaction(emoji)}
                      className="w-7 h-7 rounded-full hover:bg-white/15 text-sm flex items-center justify-center cursor-pointer transition-transform active:scale-125"
                      aria-label={`React ${emoji}`}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Comments Header */}
            <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageCircle className="w-4 h-4 text-rose-300" aria-hidden="true" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-white/80">
                  Live Comments
                </h2>
              </div>
              {watchDimensions && (
                <span className="text-[11px] font-mono text-emerald-300">
                  {watchDimensions.tierLabel} · {formatOrientationLabel(watchDimensions.orientation)}
                </span>
              )}
            </div>

            {/* Live Comments Stream */}
            <div ref={chatScrollRef} className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-2.5">
              {chatMessages.length === 0 ? (
                <p className="text-xs text-white/45 text-center py-12">
                  Be the first to comment on this live broadcast!
                </p>
              ) : (
                chatMessages.map((msg) => (
                  <div key={msg.id} className="flex items-start gap-2.5">
                    {msg.author_avatar ? (
                      <img
                        src={msg.author_avatar}
                        alt={msg.author_name}
                        referrerPolicy="no-referrer"
                        className="w-7 h-7 rounded-full object-cover shrink-0 mt-0.5"
                      />
                    ) : (
                      <span className="w-7 h-7 rounded-full bg-gradient-to-br from-[#580B1F] to-[#9F1239] text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                        {getInitials(msg.author_name)}
                      </span>
                    )}
                    <div className="min-w-0 flex-1 rounded-2xl bg-white/7 border border-white/8 px-3 py-2 text-xs leading-relaxed break-words">
                      <div className="flex items-start justify-between gap-2 mb-0.5">
                        <span className="font-bold text-rose-300 break-words leading-snug">{msg.author_name}</span>
                        <span className="text-[10px] font-mono text-white/40 shrink-0 pt-0.5">
                          {formatClock(msg.created_at)}
                        </span>
                      </div>
                      <p className="text-white/95">{msg.body}</p>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Comment Composer */}
            <form
              onSubmit={handleSendChat}
              className="p-3 border-t border-white/10 bg-black/35 flex items-center gap-2"
            >
              <input
                type="text"
                value={chatDraft}
                onChange={(e) => setChatDraft(e.target.value)}
                placeholder="Write a comment..."
                className="flex-1 min-w-0 min-h-[42px] px-4 rounded-full bg-white/10 border border-white/10 text-xs text-white placeholder:text-white/45 focus:outline-none focus:border-rose-400"
              />
              <button
                type="submit"
                disabled={!chatDraft.trim()}
                aria-label="Send comment"
                className="w-10 h-10 rounded-full bg-[#881337] hover:bg-[#9F1239] text-white flex items-center justify-center disabled:opacity-40 cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>
          </aside>
        )}
      </div>
    );
  }

  // ==========================
  // VIEW 3: LIVESTREAM LOBBY
  // ==========================
  return (
    <div className="h-full min-h-0 overflow-y-auto bg-[#FCF9FA] dark:bg-zinc-950 text-[#1C1014] dark:text-zinc-100">
      <div className="max-w-6xl mx-auto px-3.5 sm:px-6 py-4 sm:py-6 space-y-5 pb-12">
        {/* Hero Header */}
        <section className="rounded-3xl bg-gradient-to-br from-[#3A0413] via-[#580B1F] to-[#881337] text-white p-5 sm:p-7 shadow-xl border border-rose-900/40 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-rose-200">
              <Radio className="w-4 h-4" aria-hidden="true" />
              <span>ONEWALL Live</span>
            </div>
            <h1 className="font-serif text-2xl sm:text-3xl font-bold tracking-tight">
              Broadcast Live on Phone, Desktop, or OBS Studio
            </h1>
            <p className="text-xs sm:text-sm text-rose-100/85 leading-relaxed">
              Stream directly from your mobile camera, share your screen up to 250 FPS, or connect
              OBS Studio via WHIP with instant shareable watch links.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleOpenStudio()}
              className="min-h-[46px] px-5 rounded-full bg-white text-[#4C0519] hover:bg-rose-50 text-sm font-bold inline-flex items-center gap-2 cursor-pointer shadow-lg whitespace-nowrap"
            >
              <Radio className="w-4 h-4 text-[#881337]" aria-hidden="true" />
              <span>Go Live</span>
            </button>
            <button
              type="button"
              onClick={() => void refreshStreamsList()}
              className="min-h-[46px] px-4 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>
        </section>

        {/* Join by Link/Code + Filters */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {(
              [
                { id: 'all', label: 'All Live' },
                { id: 'camera', label: 'Phone & Cam' },
                { id: 'screen', label: 'Screen Share' },
                { id: 'obs', label: 'OBS Studio' },
              ] as const
            ).map((tab) => {
              const active = sourceFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSourceFilter(tab.id)}
                  className={`min-h-[38px] px-3.5 rounded-full text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#881337] text-white shadow-xs'
                      : 'bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 text-[#5C434B] dark:text-zinc-100 hover:bg-[#F7EFF2] dark:hover:bg-zinc-800'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const parsed = extractLiveCodeFromInput(joinInput);
              if (!parsed) {
                setLobbyNotice('Paste a stream link or code like LIVE-A1B2C3.');
                return;
              }
              setLobbyNotice(null);
              void openWatchStream(parsed);
            }}
            className="flex items-center gap-2 w-full sm:w-auto"
          >
            <input
              type="text"
              value={joinInput}
              onChange={(e) => setJoinInput(e.target.value)}
              placeholder="Paste live link or LIVE-code..."
              className="flex-1 sm:w-64 min-h-[40px] px-3.5 rounded-full bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 text-xs text-[#1C1014] dark:text-white placeholder:text-[#6F545D] dark:placeholder:text-zinc-300 focus:outline-none focus:border-[#881337]"
            />
            <button
              type="submit"
              className="min-h-[40px] px-4 rounded-full bg-[#4C0519] hover:bg-[#6B0F2B] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              Watch
            </button>
          </form>
        </div>

        {lobbyNotice && (
          <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
            <span>{lobbyNotice}</span>
            <button
              type="button"
              onClick={() => setLobbyNotice(null)}
              className="p-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Active Streams Grid */}
        {isLoadingStreams ? (
          <div className="py-16 flex flex-col items-center justify-center text-sm text-[#6F545D] dark:text-zinc-200 gap-2">
            <Loader2 className="w-6 h-6 animate-spin text-[#881337] dark:text-rose-300" aria-hidden="true" />
            <span>Loading active livestreams...</span>
          </div>
        ) : filteredStreams.length === 0 ? (
          <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 p-8 sm:p-12 text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[#F7EFF2] dark:bg-zinc-800 text-[#881337] dark:text-rose-300 flex items-center justify-center">
              <Radio className="w-7 h-7" aria-hidden="true" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <h2 className="text-lg font-bold text-[#1C1014] dark:text-white">
                No active livestreams right now
              </h2>
              <p className="text-xs sm:text-sm text-[#6F545D] dark:text-zinc-200">
                Be the first to go live on phone, share your screen up to 250 FPS, or connect OBS
                Studio.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleOpenStudio()}
              className="min-h-[44px] px-6 rounded-full bg-[#881337] hover:bg-[#9F1239] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <span>Start a Livestream</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredStreams.map((stream) => {
              const watchUrl = buildLiveWatchUrl(accountSlot, stream.code);
              return (
                <article
                  key={stream.code}
                  className="rounded-2xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 overflow-hidden shadow-xs hover:shadow-md transition-shadow flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() => void openWatchStream(stream.code, stream)}
                    className="relative aspect-video w-full bg-gradient-to-br from-[#2B0713] via-[#4C0519] to-[#111319] text-left p-4 flex flex-col justify-between cursor-pointer group"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold uppercase tracking-wide">
                        LIVE
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-black/50 backdrop-blur-sm text-white text-[11px] font-mono inline-flex items-center gap-1 tabular-nums">
                        <Eye className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                        {stream.viewer_count}
                      </span>
                    </div>

                    <div className="flex items-center justify-center">
                      <span className="w-12 h-12 rounded-full bg-white/15 group-hover:bg-white/25 group-hover:scale-105 transition-all flex items-center justify-center text-white border border-white/20">
                        {stream.source_mode === 'obs' ? (
                          <Terminal className="w-5 h-5" aria-hidden="true" />
                        ) : stream.source_mode === 'screen' ? (
                          <Monitor className="w-5 h-5" aria-hidden="true" />
                        ) : (
                          <Radio className="w-5 h-5" aria-hidden="true" />
                        )}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-white/85">
                      <span className="font-semibold">{formatLiveSourceLabel(stream)}</span>
                      <span className="font-mono">{stream.category}</span>
                    </div>
                  </button>

                  <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={() => onOpenProfile(stream.host_id)}
                        className="shrink-0 cursor-pointer"
                      >
                        {stream.host_avatar ? (
                          <img
                            src={stream.host_avatar}
                            alt={stream.host_name}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-full object-cover border border-[#E7D5DA] dark:border-zinc-700"
                          />
                        ) : (
                          <span className="w-10 h-10 rounded-full bg-gradient-to-br from-[#580B1F] to-[#9F1239] text-white text-xs font-bold flex items-center justify-center">
                            {getInitials(stream.host_name)}
                          </span>
                        )}
                      </button>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-sm font-bold text-[#1C1014] dark:text-white break-words leading-snug">
                          {stream.title}
                        </h3>
                        <div className="flex items-center flex-wrap gap-1 text-xs text-[#6F545D] dark:text-zinc-200 mt-0.5">
                          <span className="break-words leading-snug">{stream.host_name}</span>
                          <UserBadges
                            isOwner={stream.host_is_owner}
                            isDeveloper={
                              Boolean(stream.host_is_developer) ||
                              Boolean(membersMap[stream.host_id]?.is_developer) ||
                              developerUserIds.includes(stream.host_id)
                            }
                            isVerified={stream.host_is_verified}
                            compact
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void openWatchStream(stream.code, stream)}
                        className="flex-1 min-h-[38px] px-3 rounded-xl bg-[#881337] hover:bg-[#9F1239] text-white text-xs font-bold cursor-pointer"
                      >
                        Watch Stream
                      </button>
                      <button
                        type="button"
                        onClick={() => copyText(watchUrl, 'link')}
                        title="Copy share link"
                        aria-label="Copy share link"
                        className="min-h-[38px] px-3 rounded-xl bg-[#F7EFF2] dark:bg-zinc-800 hover:bg-[#EFE2E6] dark:hover:bg-zinc-700 text-[#4C0519] dark:text-zinc-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Link</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
