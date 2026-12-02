import type { RealtimeChannel, User } from '@supabase/supabase-js';
import {
  Check,
  ChevronDown,
  Gauge,
  Maximize2,
  MessageCircle,
  Mic,
  MicOff,
  Minimize2,
  Monitor,
  MonitorOff,
  PhoneCall,
  PhoneOff,
  Send,
  ShieldCheck,
  SwitchCamera,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CallLogOutcome } from '../lib/callLog';
import {
  getMessageGroupMeta,
  getMessengerBubbleRadiusClass,
} from '../lib/messageGrouping';
import {
  playMessengerCallConnectedSound,
  playMessengerCallEndedSound,
  playMessengerDialToneCycle,
} from '../lib/notificationSound';
import {
  applyScreenFpsConstraints,
  SCREEN_SHARE_FPS_OPTIONS,
  type ScreenShareFps,
  startDisplayCaptureWithFps,
} from '../lib/screenShare';
import { supabase } from '../supabaseClient';
import type { PrivateCallRingPayload } from '../types/social';
import type { ResolvedMemberProfile } from './ProfileView';
import { UserBadges } from './RoleBadge';

export interface PrivateCallSession {
  callId: string;
  peer: ResolvedMemberProfile;
  role: 'caller' | 'callee';
  withVideo: boolean;
}

interface PrivateCallParticipant {
  user_id: string;
  display_name: string;
  avatar_url: string;
  is_owner: boolean;
  is_developer?: boolean;
  is_verified: boolean;
  mic_enabled: boolean;
  cam_enabled: boolean;
  screen_sharing: boolean;
}

interface EphemeralCallChatMessage {
  id: string;
  user_id: string;
  author_name: string;
  body: string;
  created_at: string;
}

type PrivateCallSignal =
  | {
      type: 'ready';
      from: string;
      to: string;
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
      type: 'chat-message';
      message: EphemeralCallChatMessage;
    }
  | {
      type: 'hangup';
      from: string;
    };

interface PrivateCallOverlayProps {
  session: PrivateCallSession;
  user: User;
  displayName: string;
  avatarUrl: string | null;
  isOwner: boolean;
  isDeveloper?: boolean;
  isVerified: boolean;
  latestCallRingEvent: PrivateCallRingPayload | null;
  onSendCallRingSignal: (payload: PrivateCallRingPayload) => void;
  onCallEndedLog?: (entry: {
    callId: string;
    peerId: string;
    withVideo: boolean;
    outcome: CallLogOutcome;
    durationSeconds: number;
  }) => void;
  onCallAgain: (peer: ResolvedMemberProfile, withVideo: boolean) => void;
  onOpenMessages: (partnerId: string) => void;
  onClose: () => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
  ],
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

function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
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

export function PrivateCallOverlay({
  session,
  user,
  displayName,
  avatarUrl,
  isOwner,
  isDeveloper = false,
  isVerified,
  latestCallRingEvent,
  onSendCallRingSignal,
  onCallEndedLog,
  onCallAgain,
  onOpenMessages,
  onClose,
}: PrivateCallOverlayProps) {
  const [ringStatus, setRingStatus] = useState<
    'ringing' | 'accepted' | 'declined' | 'no-answer' | 'connected' | 'ended'
  >(() => (session.role === 'caller' ? 'ringing' : 'accepted'));
  const [peerPresence, setPeerPresence] = useState<PrivateCallParticipant | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [remoteTrackRev, setRemoteTrackRev] = useState(0);
  const [localVideoRev, setLocalVideoRev] = useState(0);

  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(session.withVideo);
  const [cameraFacing, setCameraFacing] = useState<'user' | 'environment'>('user');
  const [screenSharing, setScreenSharing] = useState(false);
  const [screenFps, setScreenFps] = useState<ScreenShareFps>(60);
  const [fpsMenuOpen, setFpsMenuOpen] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [mediaNotice, setMediaNotice] = useState<string | null>(null);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [isBrowserFullscreen, setIsBrowserFullscreen] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const [chatDrawerOpen, setChatDrawerOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<EphemeralCallChatMessage[]>([]);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [chatDraft, setChatDraft] = useState('');

  const callContainerRef = useRef<HTMLDivElement>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  const callChannelRef = useRef<RealtimeChannel | null>(null);
  const isChannelSubscribedRef = useRef(false);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const peerConnRef = useRef<{
    pc: RTCPeerConnection;
    audioSender: RTCRtpSender | null;
    videoSender: RTCRtpSender | null;
    pendingIce: RTCIceCandidateInit[];
    offerSent?: boolean;
  } | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const remoteMissingTimerRef = useRef<number | null>(null);

  const micEnabledRef = useRef(micEnabled);
  micEnabledRef.current = micEnabled;
  const camEnabledRef = useRef(camEnabled);
  camEnabledRef.current = camEnabled;
  const screenSharingRef = useRef(screenSharing);
  screenSharingRef.current = screenSharing;
  const screenFpsRef = useRef(screenFps);
  screenFpsRef.current = screenFps;
  const chatDrawerOpenRef = useRef(chatDrawerOpen);
  chatDrawerOpenRef.current = chatDrawerOpen;
  const ringStatusRef = useRef(ringStatus);
  ringStatusRef.current = ringStatus;
  const elapsedSecondsRef = useRef(elapsedSeconds);
  elapsedSecondsRef.current = elapsedSeconds;
  const hasConnectedOnceRef = useRef(false);
  const hasLoggedCallRef = useRef(false);
  const lastRingEventKeyRef = useRef<string | null>(null);
  const closedRef = useRef(false);

  const displayNameRef = useRef(displayName);
  displayNameRef.current = displayName;
  const avatarUrlRef = useRef(avatarUrl);
  avatarUrlRef.current = avatarUrl;
  const isOwnerRef = useRef(isOwner);
  isOwnerRef.current = isOwner;
  const isDeveloperRef = useRef(isDeveloper);
  isDeveloperRef.current = isDeveloper;
  const isVerifiedRef = useRef(isVerified);
  isVerifiedRef.current = isVerified;
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const onSendCallRingSignalRef = useRef(onSendCallRingSignal);
  onSendCallRingSignalRef.current = onSendCallRingSignal;
  const onCallEndedLogRef = useRef(onCallEndedLog);
  onCallEndedLogRef.current = onCallEndedLog;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const emitCallLogIfCaller = useCallback(
    (explicitOutcome?: CallLogOutcome) => {
      const s = sessionRef.current;
      if (s.role !== 'caller' || hasLoggedCallRef.current) return;
      hasLoggedCallRef.current = true;
      const resolvedOutcome: CallLogOutcome =
        explicitOutcome ??
        (hasConnectedOnceRef.current
          ? 'ended'
          : ringStatusRef.current === 'declined'
            ? 'declined'
            : ringStatusRef.current === 'no-answer'
              ? 'no-answer'
              : 'missed');
      onCallEndedLogRef.current?.({
        callId: s.callId,
        peerId: s.peer.user_id,
        withVideo: s.withVideo,
        outcome: resolvedOutcome,
        durationSeconds: hasConnectedOnceRef.current ? elapsedSecondsRef.current : 0,
      });
    },
    [],
  );

  const stopMediaAndChannel = useCallback(() => {
    if (remoteMissingTimerRef.current) {
      window.clearTimeout(remoteMissingTimerRef.current);
      remoteMissingTimerRef.current = null;
    }
    isChannelSubscribedRef.current = false;

    if (peerConnRef.current) {
      try {
        peerConnRef.current.pc.close();
      } catch {
        // Ignore close error
      }
      peerConnRef.current = null;
    }
    remoteStreamRef.current = null;
    setRemoteStream(null);

    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        track.stop();
      }
      localStreamRef.current = null;
    }
    if (screenStreamRef.current) {
      for (const track of screenStreamRef.current.getTracks()) {
        track.stop();
      }
      screenStreamRef.current = null;
    }
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;

    if (callChannelRef.current) {
      const ch = callChannelRef.current;
      callChannelRef.current = null;
      void ch.untrack().finally(() => {
        void supabase.removeChannel(ch);
      });
    }
  }, []);

  const getActiveAudioTrack = useCallback((): MediaStreamTrack | null => {
    const track = localStreamRef.current?.getAudioTracks()[0] ?? null;
    if (track) track.enabled = micEnabledRef.current;
    return track;
  }, []);

  const getActiveVideoTrack = useCallback((): MediaStreamTrack | null => {
    if (screenSharingRef.current) {
      return screenStreamRef.current?.getVideoTracks()[0] ?? null;
    }
    if (camEnabledRef.current) {
      const camTrack = localStreamRef.current?.getVideoTracks()[0] ?? null;
      if (camTrack) camTrack.enabled = true;
      return camTrack;
    }
    return null;
  }, []);

  const syncPresence = useCallback(async () => {
    const ch = callChannelRef.current;
    if (!ch || !isChannelSubscribedRef.current) return;
    try {
      await ch.track({
        user_id: user.id,
        display_name: displayNameRef.current,
        avatar_url: avatarUrlRef.current ?? '',
        is_owner: isOwnerRef.current,
        is_developer: isDeveloperRef.current,
        is_verified: isVerifiedRef.current,
        mic_enabled: micEnabledRef.current,
        cam_enabled: camEnabledRef.current,
        screen_sharing: screenSharingRef.current,
      } satisfies PrivateCallParticipant);
    } catch {
      // Ignore transient track failure
    }
  }, [user.id]);

  const bindSendersFromTransceivers = useCallback(
    async (entry: NonNullable<typeof peerConnRef.current>) => {
      const transceivers = entry.pc.getTransceivers();
      const audioT = transceivers.find(
        (t) => t.receiver.track?.kind === 'audio' || t.sender.track?.kind === 'audio',
      );
      const videoT = transceivers.find(
        (t) => t.receiver.track?.kind === 'video' || t.sender.track?.kind === 'video',
      );
      if (audioT) {
        if (audioT.direction !== 'sendrecv') audioT.direction = 'sendrecv';
        entry.audioSender = audioT.sender;
        try {
          await audioT.sender.replaceTrack(getActiveAudioTrack());
        } catch {
          // Ignore
        }
      }
      if (videoT) {
        if (videoT.direction !== 'sendrecv') videoT.direction = 'sendrecv';
        entry.videoSender = videoT.sender;
        try {
          await videoT.sender.replaceTrack(getActiveVideoTrack());
        } catch {
          // Ignore
        }
      }
    },
    [getActiveAudioTrack, getActiveVideoTrack],
  );

  const pushLocalTracksToPeer = useCallback(async () => {
    const entry = peerConnRef.current;
    const ch = callChannelRef.current;
    if (!entry) return;
    const { pc } = entry;
    let needsOffer = false;

    if (!entry.audioSender || !entry.videoSender) {
      await bindSendersFromTransceivers(entry);
    }
    for (const t of pc.getTransceivers()) {
      if (t.direction !== 'sendrecv') {
        t.direction = 'sendrecv';
        needsOffer = true;
      }
    }

    const audioTrack = getActiveAudioTrack();
    const videoTrack = getActiveVideoTrack();

    if (entry.audioSender) {
      if (entry.audioSender.track !== audioTrack) {
        try {
          await entry.audioSender.replaceTrack(audioTrack);
        } catch {
          // Ignore
        }
      }
    } else if (audioTrack) {
      const t = pc.addTransceiver(audioTrack, { direction: 'sendrecv' });
      entry.audioSender = t.sender;
      needsOffer = true;
    }

    if (entry.videoSender) {
      if (entry.videoSender.track !== videoTrack) {
        try {
          await entry.videoSender.replaceTrack(videoTrack);
        } catch {
          // Ignore
        }
      }
    } else if (videoTrack) {
      const t = pc.addTransceiver(videoTrack, { direction: 'sendrecv' });
      entry.videoSender = t.sender;
      needsOffer = true;
    }

    if (needsOffer && ch && pc.signalingState === 'stable') {
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        void ch.send({
          type: 'broadcast',
          event: 'dm-call-signal',
          payload: {
            type: 'offer',
            from: user.id,
            to: session.peer.user_id,
            sdp: offer,
          } satisfies PrivateCallSignal,
        });
      } catch {
        // Ignore
      }
    }
  }, [bindSendersFromTransceivers, getActiveAudioTrack, getActiveVideoTrack, session.peer.user_id, user.id]);

  const createOrGetPeer = useCallback(
    (mode: 'offerer' | 'answerer') => {
      if (peerConnRef.current) return peerConnRef.current;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      let audioSender: RTCRtpSender | null = null;
      let videoSender: RTCRtpSender | null = null;

      if (mode === 'offerer') {
        const audioT = pc.addTransceiver('audio', { direction: 'sendrecv' });
        const videoT = pc.addTransceiver('video', { direction: 'sendrecv' });
        audioSender = audioT.sender;
        videoSender = videoT.sender;
        const aTrack = getActiveAudioTrack();
        const vTrack = getActiveVideoTrack();
        if (aTrack) void audioSender.replaceTrack(aTrack);
        if (vTrack) void videoSender.replaceTrack(vTrack);
      }

      const entry = {
        pc,
        audioSender,
        videoSender,
        pendingIce: [] as RTCIceCandidateInit[],
        offerSent: false,
      };

      pc.ontrack = (event) => {
        const current = remoteStreamRef.current;
        const nextStream = new MediaStream(current ? current.getTracks() : []);
        if (!nextStream.getTracks().some((t) => t.id === event.track.id)) {
          nextStream.addTrack(event.track);
        }
        remoteStreamRef.current = nextStream;
        setRemoteStream(nextStream);
        setRemoteTrackRev((n) => n + 1);
      };

      pc.onicecandidate = (event) => {
        if (event.candidate && callChannelRef.current && isChannelSubscribedRef.current) {
          void callChannelRef.current.send({
            type: 'broadcast',
            event: 'dm-call-signal',
            payload: {
              type: 'ice-candidate',
              from: user.id,
              to: sessionRef.current.peer.user_id,
              candidate: event.candidate.toJSON(),
            } satisfies PrivateCallSignal,
          });
        }
      };

      peerConnRef.current = entry;
      return entry;
    },
    [getActiveAudioTrack, getActiveVideoTrack, user.id],
  );

  const handleCloseCleanly = useCallback(
    async (notifyPeer: boolean, playEndSound = true) => {
      if (closedRef.current) return;
      closedRef.current = true;

      const s = sessionRef.current;
      emitCallLogIfCaller();

      if (notifyPeer) {
        const signalType: PrivateCallRingPayload['type'] =
          s.role === 'caller' && ringStatusRef.current === 'ringing'
            ? 'call-cancelled'
            : 'call-ended';

        onSendCallRingSignalRef.current({
          type: signalType,
          call_id: s.callId,
          room_code: '',
          passcode: '',
          caller_id: s.role === 'caller' ? user.id : s.peer.user_id,
          caller_name: s.role === 'caller' ? displayNameRef.current : s.peer.display_name,
          caller_avatar: s.role === 'caller' ? (avatarUrlRef.current ?? '') : s.peer.avatar_url,
          caller_is_owner: s.role === 'caller' ? isOwnerRef.current : s.peer.is_owner,
          caller_is_developer:
            s.role === 'caller' ? isDeveloperRef.current : Boolean(s.peer.is_developer),
          caller_is_verified: s.role === 'caller' ? isVerifiedRef.current : s.peer.is_verified,
          recipient_id: s.role === 'caller' ? s.peer.user_id : user.id,
          with_video: s.withVideo,
          created_at: new Date().toISOString(),
        });

        if (callChannelRef.current) {
          try {
            await callChannelRef.current.send({
              type: 'broadcast',
              event: 'dm-call-signal',
              payload: { type: 'hangup', from: user.id } satisfies PrivateCallSignal,
            });
          } catch {
            // Ignore
          }
        }
      }

      stopMediaAndChannel();
      if (playEndSound) {
        playMessengerCallEndedSound();
      }
      if (document.fullscreenElement) {
        try {
          await document.exitFullscreen();
        } catch {
          // Ignore
        }
      }
      onCloseRef.current();
    },
    [emitCallLogIfCaller, stopMediaAndChannel, user.id],
  );

  // Acquire local media & join private 1-on-1 signaling channel concurrently
  // Dependencies ONLY track the active call session identity so parent re-renders never tear down the call!
  useEffect(() => {
    closedRef.current = false;
    hasConnectedOnceRef.current = false;
    hasLoggedCallRef.current = false;
    isChannelSubscribedRef.current = false;
    let cancelled = false;

    const targetPeerId = session.peer.user_id;
    const isCaller = session.role === 'caller';
    const localRoleMode: 'offerer' | 'answerer' = isCaller ? 'offerer' : 'answerer';

    const channel = supabase.channel(`onewall-dm-call:${session.callId}`, {
      config: { presence: { key: user.id } },
    });
    callChannelRef.current = channel;

    const sendCallerOfferIfReady = async (force = false) => {
      if (!isCaller || !isChannelSubscribedRef.current || cancelled) return;
      const existing = peerConnRef.current;
      if (existing && existing.offerSent && !force) return;
      const entry = createOrGetPeer('offerer');
      if (entry.offerSent && !force) return;
      if (entry.pc.signalingState !== 'stable') return;
      entry.offerSent = true;
      try {
        const offer = await entry.pc.createOffer();
        await entry.pc.setLocalDescription(offer);
        void channel.send({
          type: 'broadcast',
          event: 'dm-call-signal',
          payload: {
            type: 'offer',
            from: user.id,
            to: targetPeerId,
            sdp: offer,
          } satisfies PrivateCallSignal,
        });
      } catch {
        entry.offerSent = false;
      }
    };

    channel
      .on('presence', { event: 'sync' }, async () => {
        if (cancelled) return;
        const state = channel.presenceState<PrivateCallParticipant>();
        let remote: PrivateCallParticipant | null = null;
        for (const entries of Object.values(state)) {
          if (Array.isArray(entries) && entries.length > 0) {
            if (entries[0].user_id === targetPeerId) {
              remote = entries[0];
            }
          }
        }
        setPeerPresence(remote);

        if (remote) {
          if (remoteMissingTimerRef.current) {
            window.clearTimeout(remoteMissingTimerRef.current);
            remoteMissingTimerRef.current = null;
          }
          if (isCaller) {
            await sendCallerOfferIfReady();
          } else {
            // Ensure caller knows callee is subscribed & ready
            void channel.send({
              type: 'broadcast',
              event: 'dm-call-signal',
              payload: {
                type: 'ready',
                from: user.id,
                to: targetPeerId,
              } satisfies PrivateCallSignal,
            });
          }
          return;
        }

        // Brief grace period before concluding peer dropped cleanly
        if (hasConnectedOnceRef.current && peerConnRef.current && !remoteMissingTimerRef.current) {
          remoteMissingTimerRef.current = window.setTimeout(() => {
            remoteMissingTimerRef.current = null;
            const pcState = peerConnRef.current?.pc.iceConnectionState;
            if (pcState !== 'connected' && pcState !== 'completed') {
              void handleCloseCleanly(false, true);
            }
          }, 5000);
        }
      })
      .on('broadcast', { event: 'dm-call-signal' }, async ({ payload }) => {
        if (cancelled) return;
        const signal = payload as PrivateCallSignal;
        if (!signal) return;

        if (signal.type === 'hangup') {
          if (signal.from !== user.id) {
            void handleCloseCleanly(false, true);
          }
          return;
        }

        if (signal.type === 'chat-message') {
          setChatMessages((prev) => [
            ...prev.filter((m) => m.id !== signal.message.id),
            signal.message,
          ]);
          if (!chatDrawerOpenRef.current && signal.message.user_id !== user.id) {
            setUnreadChatCount((n) => n + 1);
          }
          return;
        }

        if (signal.to !== user.id) return;

        if (signal.type === 'ready') {
          if (isCaller) {
            await sendCallerOfferIfReady(
              Boolean(peerConnRef.current && !peerConnRef.current.pc.remoteDescription),
            );
          }
          return;
        }

        const entry = createOrGetPeer(signal.type === 'offer' ? 'answerer' : localRoleMode);
        const { pc } = entry;

        try {
          if (signal.type === 'offer') {
            if (pc.signalingState !== 'stable') {
              try {
                await pc.setLocalDescription({ type: 'rollback' });
              } catch {
                // Ignore
              }
            }
            await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
            await bindSendersFromTransceivers(entry);
            for (const ice of entry.pendingIce) {
              await pc.addIceCandidate(new RTCIceCandidate(ice));
            }
            entry.pendingIce = [];
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            void channel.send({
              type: 'broadcast',
              event: 'dm-call-signal',
              payload: {
                type: 'answer',
                from: user.id,
                to: signal.from,
                sdp: answer,
              } satisfies PrivateCallSignal,
            });
          } else if (signal.type === 'answer') {
            await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
            for (const ice of entry.pendingIce) {
              await pc.addIceCandidate(new RTCIceCandidate(ice));
            }
            entry.pendingIce = [];
          } else if (signal.type === 'ice-candidate') {
            if (pc.remoteDescription) {
              await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
            } else {
              entry.pendingIce.push(signal.candidate);
            }
          }
        } catch {
          // Ignore transient signaling race
        }
      })
      .subscribe(async (status) => {
        if (cancelled) return;
        if (status === 'SUBSCRIBED') {
          isChannelSubscribedRef.current = true;
          await syncPresence();
          if (!isCaller) {
            void channel.send({
              type: 'broadcast',
              event: 'dm-call-signal',
              payload: {
                type: 'ready',
                from: user.id,
                to: targetPeerId,
              } satisfies PrivateCallSignal,
            });
          } else {
            // Check if peer was already tracked in presence before subscribe completed
            const state = channel.presenceState<PrivateCallParticipant>();
            const hasRemote = Object.values(state).some(
              (entries) => Array.isArray(entries) && entries.some((e) => e.user_id === targetPeerId),
            );
            if (hasRemote) {
              await sendCallerOfferIfReady();
            }
          }
        }
      });

    const acquireLocalMedia = async () => {
      let acquired: MediaStream | null = null;
      let nextMic = false;
      let nextCam = false;
      try {
        acquired = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: session.withVideo ? { facingMode: 'user' } : false,
        });
        nextMic = acquired.getAudioTracks().length > 0;
        nextCam = session.withVideo && acquired.getVideoTracks().length > 0;
      } catch {
        try {
          acquired = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
          nextMic = acquired.getAudioTracks().length > 0;
          nextCam = false;
          if (session.withVideo) {
            setMediaNotice('Camera unavailable — joined with microphone audio.');
          }
        } catch {
          setMediaNotice('Joined in listen mode (mic & camera permission denied).');
        }
      }

      if (cancelled) {
        acquired?.getTracks().forEach((t) => t.stop());
        return;
      }

      localStreamRef.current = acquired;
      setMicEnabled(nextMic);
      micEnabledRef.current = nextMic;
      setCamEnabled(nextCam);
      camEnabledRef.current = nextCam;
      setLocalVideoRev((n) => n + 1);

      await pushLocalTracksToPeer();
      await syncPresence();
    };

    void acquireLocalMedia();

    return () => {
      cancelled = true;
      stopMediaAndChannel();
    };
  }, [
    bindSendersFromTransceivers,
    createOrGetPeer,
    handleCloseCleanly,
    pushLocalTracksToPeer,
    session.callId,
    session.peer.user_id,
    session.role,
    session.withVideo,
    stopMediaAndChannel,
    syncPresence,
    user.id,
  ]);

  // Listen to incoming call ring events (accepted / declined / ended)
  useEffect(() => {
    if (!latestCallRingEvent) return;
    if (latestCallRingEvent.call_id !== session.callId) return;
    const key = `${latestCallRingEvent.call_id}:${latestCallRingEvent.type}`;
    if (lastRingEventKeyRef.current === key) return;
    lastRingEventKeyRef.current = key;

    if (latestCallRingEvent.type === 'call-accepted') {
      setRingStatus((cur) => (cur === 'ringing' ? 'accepted' : cur));
    } else if (latestCallRingEvent.type === 'call-declined') {
      playMessengerCallEndedSound();
      setRingStatus('declined');
      emitCallLogIfCaller('declined');
    } else if (latestCallRingEvent.type === 'call-ended') {
      void handleCloseCleanly(false, true);
    }
  }, [emitCallLogIfCaller, handleCloseCleanly, latestCallRingEvent, session.callId]);

  // Outgoing dialtone loop + ring retry + 45s timeout
  useEffect(() => {
    if (session.role !== 'caller' || ringStatus !== 'ringing' || peerPresence) return;

    playMessengerDialToneCycle();
    const dialTimer = window.setInterval(() => {
      playMessengerDialToneCycle();
      const s = sessionRef.current;
      onSendCallRingSignalRef.current({
        type: 'incoming-call',
        call_id: s.callId,
        room_code: '',
        passcode: '',
        caller_id: user.id,
        caller_name: displayNameRef.current,
        caller_avatar: avatarUrlRef.current ?? '',
        caller_is_owner: isOwnerRef.current,
        caller_is_developer: isDeveloperRef.current,
        caller_is_verified: isVerifiedRef.current,
        recipient_id: s.peer.user_id,
        with_video: s.withVideo,
        created_at: new Date().toISOString(),
      });
    }, 3200);

    const timeoutTimer = window.setTimeout(() => {
      const s = sessionRef.current;
      onSendCallRingSignalRef.current({
        type: 'call-cancelled',
        call_id: s.callId,
        room_code: '',
        passcode: '',
        caller_id: user.id,
        caller_name: displayNameRef.current,
        caller_avatar: avatarUrlRef.current ?? '',
        caller_is_owner: isOwnerRef.current,
        caller_is_developer: isDeveloperRef.current,
        caller_is_verified: isVerifiedRef.current,
        recipient_id: s.peer.user_id,
        with_video: s.withVideo,
        created_at: new Date().toISOString(),
      });
      playMessengerCallEndedSound();
      setRingStatus('no-answer');
      emitCallLogIfCaller('no-answer');
    }, 45000);

    return () => {
      window.clearInterval(dialTimer);
      window.clearTimeout(timeoutTimer);
    };
  }, [
    emitCallLogIfCaller,
    peerPresence,
    ringStatus,
    session.callId,
    session.role,
    user.id,
  ]);

  // Connected timer + chime
  useEffect(() => {
    if (!peerPresence) return;

    if (!hasConnectedOnceRef.current) {
      hasConnectedOnceRef.current = true;
      setRingStatus('connected');
      playMessengerCallConnectedSound();
    }

    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [peerPresence]);

  // Track listeners on remoteStream
  useEffect(() => {
    if (!remoteStream) return;
    const bump = () => setRemoteTrackRev((n) => n + 1);
    remoteStream.addEventListener('addtrack', bump);
    remoteStream.addEventListener('removetrack', bump);
    const tracks = remoteStream.getTracks();
    for (const t of tracks) {
      t.addEventListener('unmute', bump);
      t.addEventListener('mute', bump);
      t.addEventListener('ended', bump);
    }
    return () => {
      remoteStream.removeEventListener('addtrack', bump);
      remoteStream.removeEventListener('removetrack', bump);
      for (const t of tracks) {
        t.removeEventListener('unmute', bump);
        t.removeEventListener('mute', bump);
        t.removeEventListener('ended', bump);
      }
    };
  }, [remoteStream]);

  // Attach remote stream to video & audio elements
  useEffect(() => {
    const audioEl = remoteAudioRef.current;
    if (audioEl) {
      if (remoteStream && remoteStream.getAudioTracks().length > 0) {
        if (audioEl.srcObject !== remoteStream) {
          audioEl.srcObject = remoteStream;
        }
        audioEl.muted = speakerMuted;
        audioEl.volume = speakerMuted ? 0 : 1;
        void audioEl.play().catch(() => {
          setAutoplayBlocked(true);
        });
      } else {
        audioEl.srcObject = null;
      }
    }

    const videoEl = remoteVideoRef.current;
    if (videoEl) {
      if (remoteStream && remoteStream.getVideoTracks().length > 0) {
        if (videoEl.srcObject !== remoteStream) {
          videoEl.srcObject = remoteStream;
        }
        void videoEl.play().catch(() => {});
      } else {
        videoEl.srcObject = null;
      }
    }
  }, [
    remoteStream,
    remoteTrackRev,
    speakerMuted,
    peerPresence?.cam_enabled,
    peerPresence?.screen_sharing,
    isMinimized,
  ]);

  // Attach local stream to self-preview video element
  useEffect(() => {
    const el = localVideoRef.current;
    if (!el) return;
    const activeStream = screenSharing
      ? screenStreamRef.current
      : camEnabled
        ? localStreamRef.current
        : null;
    if (activeStream) {
      if (el.srcObject !== activeStream) {
        el.srcObject = activeStream;
      }
      void el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [camEnabled, screenSharing, isMinimized, localVideoRev]);

  useEffect(() => {
    const el = chatScrollRef.current;
    if (el && chatDrawerOpen) {
      el.scrollTop = el.scrollHeight;
    }
  }, [chatMessages.length, chatDrawerOpen]);

  async function handleToggleMic() {
    if (!localStreamRef.current || localStreamRef.current.getAudioTracks().length === 0) {
      try {
        const audioStream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        const track = audioStream.getAudioTracks()[0];
        if (!localStreamRef.current) localStreamRef.current = new MediaStream();
        if (track) {
          localStreamRef.current.addTrack(track);
          setMicEnabled(true);
          micEnabledRef.current = true;
          setLocalVideoRev((n) => n + 1);
          await pushLocalTracksToPeer();
          await syncPresence();
          setMediaNotice(null);
        }
      } catch {
        setMediaNotice('Microphone permission was denied in your browser.');
      }
      return;
    }

    const next = !micEnabled;
    for (const track of localStreamRef.current.getAudioTracks()) {
      track.enabled = next;
    }
    setMicEnabled(next);
    micEnabledRef.current = next;
    await syncPresence();
  }

  async function handleToggleCamera() {
    if (camEnabled) {
      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getVideoTracks()) {
          track.stop();
          localStreamRef.current.removeTrack(track);
        }
      }
      setCamEnabled(false);
      camEnabledRef.current = false;
      setLocalVideoRev((n) => n + 1);
      await pushLocalTracksToPeer();
      await syncPresence();
      return;
    }

    try {
      const camStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: cameraFacing },
      });
      const camTrack = camStream.getVideoTracks()[0];
      if (!localStreamRef.current) localStreamRef.current = new MediaStream();
      if (camTrack) {
        localStreamRef.current.addTrack(camTrack);
        setCamEnabled(true);
        camEnabledRef.current = true;
        setLocalVideoRev((n) => n + 1);
        await pushLocalTracksToPeer();
        await syncPresence();
        setMediaNotice(null);
      }
    } catch {
      setMediaNotice('Camera unavailable or permission denied.');
    }
  }

  async function handleFlipCamera() {
    const nextFacing = cameraFacing === 'user' ? 'environment' : 'user';
    setCameraFacing(nextFacing);
    if (!camEnabled || screenSharing) return;

    try {
      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getVideoTracks()) {
          track.stop();
          localStreamRef.current.removeTrack(track);
        }
      }
      const camStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextFacing },
      });
      const camTrack = camStream.getVideoTracks()[0];
      if (!localStreamRef.current) localStreamRef.current = new MediaStream();
      if (camTrack) {
        localStreamRef.current.addTrack(camTrack);
        setLocalVideoRev((n) => n + 1);
        await pushLocalTracksToPeer();
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = localStreamRef.current;
          void localVideoRef.current.play().catch(() => {});
        }
      }
    } catch {
      setMediaNotice('Could not switch camera on this device.');
    }
  }

  async function handleStopScreenShare() {
    if (screenStreamRef.current) {
      for (const track of screenStreamRef.current.getTracks()) {
        track.stop();
      }
      screenStreamRef.current = null;
    }
    setScreenSharing(false);
    screenSharingRef.current = false;
    setLocalVideoRev((n) => n + 1);
    await pushLocalTracksToPeer();
    await syncPresence();
  }

  async function handleSelectScreenFps(nextFps: ScreenShareFps) {
    setScreenFps(nextFps);
    screenFpsRef.current = nextFps;
    setFpsMenuOpen(false);
    if (screenSharingRef.current && screenStreamRef.current) {
      await applyScreenFpsConstraints(screenStreamRef.current, nextFps, [
        peerConnRef.current?.videoSender,
      ]);
      setMediaNotice(`Screen share target set to ${nextFps} FPS.`);
    }
  }

  async function handleToggleScreenShare(requestedFps?: ScreenShareFps) {
    if (screenSharing && !requestedFps) {
      await handleStopScreenShare();
      return;
    }
    const targetFps = requestedFps ?? screenFpsRef.current;
    try {
      const displayStream = await startDisplayCaptureWithFps(targetFps, true);
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) return;
      screenTrack.onended = () => {
        void handleStopScreenShare();
      };
      screenStreamRef.current = displayStream;
      setScreenSharing(true);
      screenSharingRef.current = true;
      setLocalVideoRev((n) => n + 1);
      await pushLocalTracksToPeer();
      await applyScreenFpsConstraints(displayStream, targetFps, [
        peerConnRef.current?.videoSender,
      ]);
      await syncPresence();
      setMediaNotice(null);
    } catch (err) {
      if (err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'AbortError')) {
        return;
      }
      setMediaNotice(
        err instanceof Error ? err.message : 'Screen sharing is unavailable on this browser.',
      );
    }
  }

  async function handleToggleBrowserFullscreen() {
    const next = !isBrowserFullscreen;
    setIsBrowserFullscreen(next);
    try {
      if (next && callContainerRef.current?.requestFullscreen) {
        await callContainerRef.current.requestFullscreen();
      } else if (!next && document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Fixed container already covers viewport
    }
  }

  function handleSendCallChat(e?: React.FormEvent) {
    e?.preventDefault();
    const clean = chatDraft.trim();
    if (!clean) return;
    const msg: EphemeralCallChatMessage = {
      id: `pchat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      user_id: user.id,
      author_name: displayName,
      body: clean,
      created_at: new Date().toISOString(),
    };
    setChatDraft('');
    setChatMessages((prev) => [...prev, msg]);
    void callChannelRef.current?.send({
      type: 'broadcast',
      event: 'dm-call-signal',
      payload: {
        type: 'chat-message',
        message: msg,
      } satisfies PrivateCallSignal,
    });
  }

  const liveRemoteVideoTracks =
    remoteStream?.getVideoTracks().filter((t) => t.readyState === 'live') ?? [];
  const peerHasVideo =
    liveRemoteVideoTracks.length > 0 &&
    (Boolean(peerPresence && (peerPresence.cam_enabled || peerPresence.screen_sharing)) ||
      liveRemoteVideoTracks.some((t) => !t.muted));

  const subtitleText = peerPresence
    ? formatDuration(elapsedSeconds)
    : ringStatus === 'declined'
      ? 'Declined'
      : ringStatus === 'no-answer'
        ? 'No answer'
        : ringStatus === 'accepted'
          ? 'Connecting...'
          : 'Ringing...';

  // Persistent hidden audio element across minimized/expanded transitions
  const sharedAudioElement = (
    <audio ref={remoteAudioRef} autoPlay playsInline className="sr-only" />
  );

  // 1. Floating Mini-PiP Window
  if (isMinimized) {
    return (
      <>
        {sharedAudioElement}
        <div
          className="fixed bottom-20 right-3 sm:bottom-5 sm:right-5 z-[65] w-44 sm:w-56 rounded-2xl overflow-hidden bg-[#111319] text-white border border-white/15 shadow-2xl"
          role="region"
          aria-label="Active private call mini player"
        >
          <div
            onClick={() => setIsMinimized(false)}
            className="relative h-36 sm:h-44 w-full cursor-pointer group bg-[#0A0B0F]"
          >
            <video
              ref={remoteVideoRef}
              autoPlay
              muted
              playsInline
              className={`w-full h-full object-contain bg-black ${peerHasVideo ? 'block' : 'hidden'}`}
            />
            {!peerHasVideo && (
              <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#2B0914] via-[#151720] to-[#0B0C10] p-3 text-center">
                {session.peer.avatar_url ? (
                  <img
                    src={session.peer.avatar_url}
                    alt={session.peer.display_name}
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 rounded-full object-cover border-2 border-emerald-400/70"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-full bg-gradient-to-br from-[#580B1F] to-[#9F1239] flex items-center justify-center text-base font-bold border-2 border-white/20">
                    {getInitials(session.peer.display_name)}
                  </div>
                )}
              </div>
            )}

            <div className="absolute inset-x-0 top-0 p-2 bg-gradient-to-b from-black/80 to-transparent flex items-center justify-between gap-1">
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-white truncate">
                  {session.peer.display_name}
                </p>
                <p className="text-[10px] font-mono text-emerald-300 tabular-nums">
                  {subtitleText}
                </p>
              </div>
              <span className="w-7 h-7 rounded-full bg-black/50 group-hover:bg-white/20 flex items-center justify-center shrink-0">
                <Maximize2 className="w-3.5 h-3.5 text-white" aria-hidden="true" />
              </span>
            </div>
          </div>

          <div className="px-2.5 py-2 bg-[#161922] border-t border-white/10 flex items-center justify-between gap-1.5">
            <button
              type="button"
              onClick={() => void handleToggleMic()}
              aria-label={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
              className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                micEnabled ? 'bg-white/15 hover:bg-white/25 text-white' : 'bg-white text-zinc-900'
              }`}
            >
              {micEnabled ? <Mic className="w-4 h-4" aria-hidden="true" /> : <MicOff className="w-4 h-4" aria-hidden="true" />}
            </button>
            <button
              type="button"
              onClick={() => void handleToggleCamera()}
              aria-label={camEnabled ? 'Turn camera off' : 'Turn camera on'}
              className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                camEnabled ? 'bg-white/15 hover:bg-white/25 text-white' : 'bg-white/10 text-zinc-400'
              }`}
            >
              {camEnabled ? <Video className="w-4 h-4" aria-hidden="true" /> : <VideoOff className="w-4 h-4" aria-hidden="true" />}
            </button>
            <button
              type="button"
              onClick={() => void handleCloseCleanly(true, true)}
              aria-label="End call"
              className="w-9 h-9 rounded-full bg-red-600 hover:bg-red-500 text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              <PhoneOff className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </>
    );
  }

  // 2. Fullscreen Messenger-style 1-on-1 Private Call Stage
  return (
    <div
      ref={callContainerRef}
      className="fixed inset-0 z-[65] h-dvh w-full flex flex-col bg-[#0A070A] text-white overflow-hidden select-none"
      role="dialog"
      aria-modal="true"
      aria-label={`Private call with ${session.peer.display_name}`}
    >
      {sharedAudioElement}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_15%,rgba(159,18,57,0.22),transparent_48%),radial-gradient(circle_at_80%_80%,rgba(76,5,25,0.28),transparent_52%)]" />

      {/* Top Overlay Header */}
      <header className="absolute inset-x-0 top-0 z-30 px-3 sm:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-4 bg-gradient-to-b from-black/85 via-black/45 to-transparent flex items-center justify-between gap-3 pointer-events-none">
        <div className="flex items-center gap-2.5 min-w-0 pointer-events-auto">
          <button
            type="button"
            onClick={() => setIsMinimized(true)}
            aria-label="Minimize call window"
            title="Minimize to mini window"
            className="w-10 h-10 rounded-full bg-white/12 hover:bg-white/22 backdrop-blur-md border border-white/10 text-white flex items-center justify-center cursor-pointer transition-colors shrink-0"
          >
            <ChevronDown className="w-5 h-5" aria-hidden="true" />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-white truncate drop-shadow">
                {session.peer.display_name}
              </h1>
              <UserBadges
                isOwner={session.peer.is_owner}
                isDeveloper={Boolean(session.peer.is_developer || peerPresence?.is_developer)}
                isVerified={session.peer.is_verified}
                compact
              />
            </div>
            <div className="flex items-center gap-2 text-xs text-white/80 font-mono tabular-nums truncate">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                <span>{session.withVideo ? 'Video Call' : 'Voice Call'}</span>
              </span>
              <span className="text-white/40">·</span>
              <span className={peerPresence ? 'text-emerald-300 font-semibold' : ''}>
                {subtitleText}
              </span>
              {screenSharing && (
                <>
                  <span className="text-white/40">·</span>
                  <span className="text-emerald-300 font-semibold">Screen {screenFps} FPS</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 pointer-events-auto">
          <button
            type="button"
            onClick={() => {
              setChatDrawerOpen((prev) => {
                const next = !prev;
                if (next) setUnreadChatCount(0);
                return next;
              });
            }}
            aria-label="Toggle call chat"
            title="In-call messages"
            className={`relative w-10 h-10 rounded-full backdrop-blur-md border border-white/10 flex items-center justify-center cursor-pointer transition-colors ${
              chatDrawerOpen
                ? 'bg-white text-zinc-900'
                : 'bg-white/12 hover:bg-white/22 text-white'
            }`}
          >
            <MessageCircle className="w-4 h-4" aria-hidden="true" />
            {unreadChatCount > 0 && !chatDrawerOpen && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#881337] text-white text-[10px] font-mono font-bold flex items-center justify-center">
                {unreadChatCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => void handleToggleBrowserFullscreen()}
            aria-label={isBrowserFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            title={isBrowserFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            className="hidden sm:inline-flex w-10 h-10 rounded-full bg-white/12 hover:bg-white/22 backdrop-blur-md border border-white/10 text-white items-center justify-center cursor-pointer transition-colors"
          >
            {isBrowserFullscreen ? (
              <Minimize2 className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Maximize2 className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Media Notice / Autoplay Banner */}
      {(mediaNotice || autoplayBlocked) && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 w-[min(92%,34rem)] px-4 py-2.5 rounded-2xl bg-zinc-900/90 backdrop-blur-xl border border-amber-400/35 text-amber-100 text-xs flex items-center justify-between gap-2 shadow-xl">
          <span className="flex items-center gap-2 min-w-0">
            <Gauge className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {autoplayBlocked ? 'Tap Resume Audio to hear call audio.' : mediaNotice}
            </span>
          </span>
          <div className="flex items-center gap-2 shrink-0">
            {autoplayBlocked && (
              <button
                type="button"
                onClick={() => {
                  if (remoteAudioRef.current) {
                    remoteAudioRef.current.muted = speakerMuted;
                    void remoteAudioRef.current.play().catch(() => {});
                  }
                  setAutoplayBlocked(false);
                }}
                className="px-2.5 py-1 rounded-full bg-amber-400 text-zinc-950 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                Resume
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMediaNotice(null);
                setAutoplayBlocked(false);
              }}
              className="p-1 text-white/70 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Main Stage */}
      <div className="relative flex-1 min-h-0 w-full flex overflow-hidden">
        <section className="relative flex-1 min-h-0 w-full h-full flex items-center justify-center">
          <video
            ref={remoteVideoRef}
            autoPlay
            muted
            playsInline
            className={`w-full h-full object-contain bg-black ${peerHasVideo ? 'block' : 'hidden'}`}
          />

          {!peerHasVideo && (
            <div className="relative w-full h-full flex flex-col items-center justify-center p-6 text-center overflow-hidden">
              {session.peer.avatar_url && (
                <img
                  src={session.peer.avatar_url}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover scale-125 blur-3xl opacity-30 pointer-events-none select-none"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-[#0B0C12]/60 to-black/80 pointer-events-none" />

              <div className="relative z-10 flex flex-col items-center max-w-sm">
                <div className="relative">
                  {(!peerPresence && ringStatus === 'ringing') && (
                    <>
                      <span className="absolute -inset-3 rounded-full border-2 border-emerald-400/45 animate-ping" />
                      <span className="absolute -inset-6 rounded-full border border-white/15" />
                    </>
                  )}
                  {peerPresence?.mic_enabled && (
                    <span className="absolute -inset-2 rounded-full border-2 border-emerald-400/45 shadow-[0_0_20px_rgba(52,211,153,0.28)]" />
                  )}
                  {session.peer.avatar_url ? (
                    <img
                      src={session.peer.avatar_url}
                      alt={session.peer.display_name}
                      referrerPolicy="no-referrer"
                      className="relative w-28 h-28 sm:w-36 sm:h-36 rounded-full object-cover border-2 border-white/30 shadow-2xl"
                    />
                  ) : (
                    <div className="relative w-28 h-28 sm:w-36 sm:h-36 rounded-full bg-gradient-to-br from-[#580B1F] to-[#9F1239] text-white text-3xl font-bold flex items-center justify-center border-2 border-white/30 shadow-2xl">
                      {getInitials(session.peer.display_name)}
                    </div>
                  )}

                  {peerPresence && (
                    <span
                      className={`absolute -bottom-1 -right-1 w-7 h-7 rounded-full flex items-center justify-center border-2 border-[#090A0F] shadow-md ${
                        peerPresence.mic_enabled
                          ? 'bg-emerald-500 text-white'
                          : 'bg-rose-600 text-white'
                      }`}
                    >
                      {peerPresence.mic_enabled ? (
                        <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <MicOff className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                    </span>
                  )}
                </div>

                <div className="mt-5 flex items-center gap-1.5 justify-center">
                  <h2 className="text-xl sm:text-2xl font-bold text-white">
                    {session.peer.display_name}
                  </h2>
                  <UserBadges
                    isOwner={session.peer.is_owner}
                    isDeveloper={Boolean(session.peer.is_developer || peerPresence?.is_developer)}
                    isVerified={session.peer.is_verified}
                    compact
                  />
                </div>

                <p className="mt-1.5 text-sm text-white/75 font-mono tabular-nums">
                  {peerPresence
                    ? `${formatDuration(elapsedSeconds)} · ${
                        peerPresence.mic_enabled ? 'Voice active' : 'Mic muted'
                      }`
                    : ringStatus === 'declined'
                      ? 'Call declined'
                      : ringStatus === 'no-answer'
                        ? 'No answer'
                        : ringStatus === 'accepted'
                          ? 'Connecting call...'
                          : session.withVideo
                            ? 'Calling on ONEWALL Video...'
                            : 'Ringing...'}
                </p>

                {!peerPresence && (ringStatus === 'declined' || ringStatus === 'no-answer') && (
                  <div className="mt-6 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => onCallAgain(session.peer, session.withVideo)}
                      className="min-h-[44px] px-4 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <PhoneCall className="w-4 h-4" aria-hidden="true" />
                      <span>Call Again</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const targetId = session.peer.user_id;
                        void handleCloseCleanly(false, false).then(() => onOpenMessages(targetId));
                      }}
                      className="min-h-[44px] px-4 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <MessageCircle className="w-4 h-4" aria-hidden="true" />
                      <span>Message</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Local Camera / Screen Share Picture-in-Picture Preview */}
          {(camEnabled || screenSharing) && (
            <div
              className={`absolute right-3 sm:right-5 bottom-24 sm:bottom-28 z-20 rounded-2xl overflow-hidden bg-zinc-900 border border-white/20 shadow-2xl transition-all ${
                screenSharing
                  ? 'w-36 h-24 sm:w-52 sm:h-32'
                  : 'w-28 h-40 sm:w-40 sm:h-52'
              }`}
            >
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className={`w-full h-full ${screenSharing ? 'object-contain' : 'object-cover'} bg-black ${
                  !screenSharing && cameraFacing === 'user' ? 'scale-x-[-1]' : ''
                }`}
              />
              <div className="absolute inset-x-1.5 bottom-1.5 flex items-center justify-between gap-1">
                <span className="px-1.5 py-0.5 rounded bg-black/70 backdrop-blur-sm text-[10px] font-semibold text-white tabular-nums">
                  {screenSharing ? `Screen · ${screenFps} FPS` : 'You'}
                </span>
                {camEnabled && !screenSharing && (
                  <button
                    type="button"
                    onClick={() => void handleFlipCamera()}
                    aria-label="Flip camera"
                    className="w-7 h-7 rounded-full bg-black/65 hover:bg-black/85 text-white flex items-center justify-center cursor-pointer"
                  >
                    <SwitchCamera className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Ephemeral In-Call Chat Drawer */}
        {chatDrawerOpen && (
          <aside className="w-full sm:w-84 lg:w-96 shrink-0 bg-[#12131A]/95 backdrop-blur-xl border-l border-white/10 flex flex-col z-30 pt-14 sm:pt-16 pb-20 sm:pb-24">
            <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between">
              <span className="text-xs font-bold text-white">In-Call Messages</span>
              <button
                type="button"
                onClick={() => setChatDrawerOpen(false)}
                className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 cursor-pointer"
                aria-label="Close call chat"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div ref={chatScrollRef} className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-3.5 flex flex-col">
              {chatMessages.length === 0 ? (
                <p className="text-xs text-white/55 text-center py-8">
                  Send quick links or notes during this private call.
                </p>
              ) : (
                chatMessages.map((msg, index) => {
                  const prev = index > 0 ? chatMessages[index - 1] : null;
                  const next = index < chatMessages.length - 1 ? chatMessages[index + 1] : null;
                  const isMine = msg.user_id === user.id;
                  const groupMeta = getMessageGroupMeta({
                    prevSenderId: prev?.user_id,
                    currentSenderId: msg.user_id,
                    nextSenderId: next?.user_id,
                  });
                  const radiusClass = getMessengerBubbleRadiusClass(groupMeta.position, isMine);
                  return (
                    <div
                      key={msg.id}
                      data-group-position={groupMeta.position}
                      className={`w-full flex flex-col ${isMine ? 'items-end' : 'items-start'} ${
                        groupMeta.sameAsPrev ? 'mt-[2px]' : 'mt-3 first:mt-0'
                      }`}
                    >
                      {!groupMeta.sameAsPrev && (
                        <span className="text-[10px] text-white/50 mb-1 font-mono">
                          {isMine ? 'You' : msg.author_name} · {formatClock(msg.created_at)}
                        </span>
                      )}
                      <div
                        className={`w-fit max-w-[88%] min-w-0 ${radiusClass} px-3.5 py-2 text-xs leading-relaxed break-words ${
                          isMine
                            ? 'bg-[#881337] text-white'
                            : 'bg-white/12 text-white'
                        }`}
                      >
                        {msg.body}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <form
              onSubmit={(e) => handleSendCallChat(e)}
              className="p-3 border-t border-white/10 bg-black/30 flex items-end gap-2 shrink-0"
            >
              <textarea
                rows={1}
                value={chatDraft}
                onChange={(e) => setChatDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendCallChat();
                  }
                }}
                placeholder="Send a message..."
                className="flex-1 min-w-0 min-h-[42px] max-h-28 resize-none px-3.5 py-2 rounded-full bg-white/10 border border-white/10 focus:border-rose-400 focus:outline-none text-xs sm:text-sm text-white placeholder:text-white/45"
              />
              <button
                type="submit"
                disabled={!chatDraft.trim()}
                className="w-[42px] h-[42px] rounded-full bg-[#881337] hover:bg-[#9F1239] text-white flex items-center justify-center disabled:opacity-40 cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>
          </aside>
        )}
      </div>

      {/* Bottom Glass Control Bar */}
      <footer className="absolute inset-x-0 bottom-0 z-30 pb-[max(1rem,env(safe-area-inset-bottom))] pt-8 px-2.5 bg-gradient-to-t from-black/90 via-black/45 to-transparent flex flex-col items-center justify-end gap-2.5 pointer-events-none">
        {fpsMenuOpen && (
          <div className="pointer-events-auto rounded-2xl bg-zinc-900/95 backdrop-blur-xl border border-white/15 p-2 shadow-2xl flex items-center gap-1.5">
            <span className="px-2 text-[11px] font-semibold text-white/70 whitespace-nowrap">
              4K Screen FPS
            </span>
            {SCREEN_SHARE_FPS_OPTIONS.map((fpsOption) => {
              const active = screenFps === fpsOption;
              return (
                <button
                  key={fpsOption}
                  type="button"
                  onClick={() => void handleSelectScreenFps(fpsOption)}
                  className={`min-h-[34px] px-2.5 rounded-xl text-xs font-mono font-bold inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap tabular-nums ${
                    active
                      ? 'bg-[#9F1239] text-white'
                      : 'bg-white/10 hover:bg-white/20 text-white/85'
                  }`}
                >
                  {active && <Check className="w-3 h-3" aria-hidden="true" />}
                  <span>{fpsOption}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="pointer-events-auto max-w-full overflow-x-auto inline-flex items-center gap-1.5 sm:gap-2.5 px-2.5 sm:px-4 py-2 rounded-full bg-zinc-900/85 backdrop-blur-xl border border-white/15 shadow-2xl">
          <button
            type="button"
            onClick={() => void handleToggleCamera()}
            title={camEnabled ? 'Turn off camera' : 'Turn on camera'}
            aria-label={camEnabled ? 'Turn off camera' : 'Turn on camera'}
            className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center cursor-pointer transition-all shrink-0 ${
              camEnabled
                ? 'bg-white/15 hover:bg-white/25 text-white'
                : 'bg-white text-zinc-900 hover:bg-zinc-200'
            }`}
          >
            {camEnabled ? (
              <Video className="w-5 h-5" aria-hidden="true" />
            ) : (
              <VideoOff className="w-5 h-5" aria-hidden="true" />
            )}
          </button>

          {camEnabled && !screenSharing && (
            <button
              type="button"
              onClick={() => void handleFlipCamera()}
              title="Flip camera"
              aria-label="Flip camera"
              className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer transition-all shrink-0"
            >
              <SwitchCamera className="w-5 h-5" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleToggleMic()}
            title={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
            aria-label={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
            className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center cursor-pointer transition-all shrink-0 ${
              micEnabled
                ? 'bg-white/15 hover:bg-white/25 text-white'
                : 'bg-white text-zinc-900 hover:bg-zinc-200'
            }`}
          >
            {micEnabled ? (
              <Mic className="w-5 h-5" aria-hidden="true" />
            ) : (
              <MicOff className="w-5 h-5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setSpeakerMuted((prev) => !prev)}
            title={speakerMuted ? 'Unmute call audio' : 'Mute call audio'}
            aria-label={speakerMuted ? 'Unmute call audio' : 'Mute call audio'}
            className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center cursor-pointer transition-all shrink-0 ${
              speakerMuted
                ? 'bg-white text-zinc-900 hover:bg-zinc-200'
                : 'bg-white/15 hover:bg-white/25 text-white'
            }`}
          >
            {speakerMuted ? (
              <VolumeX className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Volume2 className="w-5 h-5" aria-hidden="true" />
            )}
          </button>

          <div className="inline-flex items-center rounded-full bg-white/10 p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleToggleScreenShare()}
              title={screenSharing ? 'Stop sharing screen' : `Share 4K screen (${screenFps} FPS)`}
              aria-label={screenSharing ? 'Stop sharing screen' : 'Share 4K screen'}
              className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center cursor-pointer transition-all ${
                screenSharing
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-white'
                  : 'hover:bg-white/15 text-white'
              }`}
            >
              {screenSharing ? (
                <MonitorOff className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Monitor className="w-5 h-5" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setFpsMenuOpen((prev) => !prev)}
              title="Select screen share FPS"
              aria-label="Select screen share FPS"
              className={`h-10 sm:h-11 px-2 rounded-full text-[11px] font-mono font-bold cursor-pointer transition-colors tabular-nums ${
                fpsMenuOpen
                  ? 'bg-white text-zinc-900'
                  : 'text-white/85 hover:bg-white/15'
              }`}
            >
              {screenFps}fps
            </button>
          </div>

          <button
            type="button"
            onClick={() => void handleCloseCleanly(true, true)}
            title="End call"
            aria-label="End call"
            className="w-14 h-11 sm:h-12 rounded-full bg-red-600 hover:bg-red-500 text-white flex items-center justify-center cursor-pointer transition-all shadow-lg shadow-red-600/35 shrink-0"
          >
            <PhoneOff className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
      </footer>
    </div>
  );
}
