import type { ScreenOrientation } from '../types/livestream';

export const SCREEN_SHARE_FPS_OPTIONS = [30, 60, 120, 250] as const;
export type ScreenShareFps = (typeof SCREEN_SHARE_FPS_OPTIONS)[number];

export interface ResolutionTier {
  id: '4k' | '1440p' | '1080p' | '720p' | '480p';
  label: string;
  longSide: number;
  shortSide: number;
  bitrate30: number;
  bitrate60: number;
  bitrateHighFps: number;
}

export const SCREEN_RESOLUTION_LADDER: readonly ResolutionTier[] = [
  {
    id: '4k',
    label: '4K UHD',
    longSide: 3840,
    shortSide: 2160,
    bitrate30: 16_000_000,
    bitrate60: 26_000_000,
    bitrateHighFps: 36_000_000,
  },
  {
    id: '1440p',
    label: '1440p',
    longSide: 2560,
    shortSide: 1440,
    bitrate30: 10_000_000,
    bitrate60: 16_000_000,
    bitrateHighFps: 24_000_000,
  },
  {
    id: '1080p',
    label: '1080p',
    longSide: 1920,
    shortSide: 1080,
    bitrate30: 6_000_000,
    bitrate60: 9_500_000,
    bitrateHighFps: 14_000_000,
  },
  {
    id: '720p',
    label: '720p',
    longSide: 1280,
    shortSide: 720,
    bitrate30: 3_000_000,
    bitrate60: 4_800_000,
    bitrateHighFps: 7_200_000,
  },
  {
    id: '480p',
    label: '480p',
    longSide: 854,
    shortSide: 480,
    bitrate30: 1_500_000,
    bitrate60: 2_400_000,
    bitrateHighFps: 3_400_000,
  },
] as const;

export interface VideoDimensionsInfo {
  width: number;
  height: number;
  aspectRatio: number;
  orientation: ScreenOrientation;
  tierLabel: string;
  fps?: number | null;
}

export function isDisplayMediaSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function')
  );
}

export function isLikelyMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

export function detectOrientationFromDimensions(
  width: number,
  height: number,
): ScreenOrientation {
  if (width > height) return 'landscape';
  if (height > width) return 'portrait';
  return 'square';
}

export function getResolutionTierLabel(width: number, height: number): string {
  const longSide = Math.max(width, height);
  const shortSide = Math.min(width, height);
  if (longSide >= 3800 && shortSide >= 2100) return '4K UHD';
  if (longSide >= 2500 && shortSide >= 1400) return '1440p';
  if (longSide >= 1900 && shortSide >= 1050) return '1080p';
  if (longSide >= 1260 && shortSide >= 700) return '720p';
  if (longSide >= 800 && shortSide >= 460) return '480p';
  return `${Math.round(shortSide)}p`;
}

export function classifyVideoDimensions(
  width: number,
  height: number,
  fps?: number | null,
): VideoDimensionsInfo | null {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    return null;
  }
  const cleanW = Math.round(width);
  const cleanH = Math.round(height);
  return {
    width: cleanW,
    height: cleanH,
    aspectRatio: cleanW / cleanH,
    orientation: detectOrientationFromDimensions(cleanW, cleanH),
    tierLabel: getResolutionTierLabel(cleanW, cleanH),
    fps: typeof fps === 'number' && Number.isFinite(fps) && fps > 0 ? Math.round(fps) : null,
  };
}

export function readTrackDimensions(track?: MediaStreamTrack | null): VideoDimensionsInfo | null {
  if (!track || typeof track.getSettings !== 'function') return null;
  const settings = track.getSettings();
  const w = settings.width ?? 0;
  const h = settings.height ?? 0;
  return classifyVideoDimensions(w, h, settings.frameRate ?? null);
}

export function readVideoElementDimensions(
  videoEl?: HTMLVideoElement | null,
  track?: MediaStreamTrack | null,
): VideoDimensionsInfo | null {
  const settings = track?.getSettings?.();
  const fps = settings?.frameRate ?? null;
  if (videoEl && videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
    return classifyVideoDimensions(videoEl.videoWidth, videoEl.videoHeight, fps);
  }
  return readTrackDimensions(track);
}

export function getBitrateForTierAndFps(tierIndex: number, fps: ScreenShareFps): number {
  const tier =
    SCREEN_RESOLUTION_LADDER[
      Math.max(0, Math.min(SCREEN_RESOLUTION_LADDER.length - 1, tierIndex))
    ];
  if (fps >= 120) return tier.bitrateHighFps;
  if (fps >= 60) return tier.bitrate60;
  return tier.bitrate30;
}

export function getBitrateForScreenFps(fps: ScreenShareFps): number {
  return getBitrateForTierAndFps(0, fps);
}

export function getMinimumTierForDimensions(width?: number, height?: number): number {
  if (!width || !height || width <= 0 || height <= 0) return 0;
  const longSide = Math.max(width, height);
  const shortSide = Math.min(width, height);
  for (let i = 0; i < SCREEN_RESOLUTION_LADDER.length; i++) {
    const tier = SCREEN_RESOLUTION_LADDER[i];
    if (longSide >= tier.longSide * 0.9 || shortSide >= tier.shortSide * 0.9) {
      return i;
    }
  }
  return SCREEN_RESOLUTION_LADDER.length - 1;
}

function getTierAlignedDimensions(
  tier: ResolutionTier,
  orientation: ScreenOrientation,
): { width: number; height: number } {
  if (orientation === 'portrait') {
    return { width: tier.shortSide, height: tier.longSide };
  }
  if (orientation === 'square') {
    return { width: tier.shortSide, height: tier.shortSide };
  }
  return { width: tier.longSide, height: tier.shortSide };
}

export async function startDisplayCaptureWithFps(
  fps: ScreenShareFps,
  includeAudio = true,
): Promise<MediaStream> {
  if (!isDisplayMediaSupported()) {
    throw new Error(
      isLikelyMobileDevice()
        ? 'Your mobile browser does not expose screen capture here. Open ONEWALL in Chrome/Edge on Android or Safari 17+ to share your screen, or share your camera instead.'
        : 'Screen sharing is not supported in this browser.',
    );
  }

  const isMobile = isLikelyMobileDevice();

  // On mobile, avoid 16:9 width/height ideals or max bounds that cause Android
  // MediaProjection/VideoTrackAdapter to lock portrait or downscale to ~221p.
  const attempts: DisplayMediaStreamOptions[] = isMobile
    ? [
        {
          video: {
            frameRate: { ideal: Math.min(fps, 60) },
          },
          audio: includeAudio,
        },
        {
          video: true,
          audio: includeAudio,
        },
        {
          video: true,
          audio: false,
        },
      ]
    : [
        {
          video: {
            frameRate: { ideal: fps, max: fps },
            width: { ideal: 3840, max: 4096 },
            height: { ideal: 2160, max: 4096 },
          },
          audio: includeAudio,
        },
        {
          video: {
            frameRate: { ideal: fps },
            width: { ideal: 2560, max: 4096 },
            height: { ideal: 1440, max: 4096 },
          },
          audio: includeAudio,
        },
        {
          video: {
            frameRate: { ideal: fps },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: includeAudio,
        },
        {
          video: {
            frameRate: { ideal: fps },
          },
          audio: includeAudio,
        },
        {
          video: true,
          audio: false,
        },
      ];

  let lastError: unknown = null;
  for (const constraints of attempts) {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia(constraints);
      const track = stream.getVideoTracks()[0];
      if (track) {
        if ('contentHint' in track) {
          track.contentHint = fps >= 120 ? 'motion' : 'detail';
        }
        if (!isMobile) {
          const initialDims = readTrackDimensions(track);
          const frameRateConstraint = { ideal: fps, max: fps };
          if (initialDims && Math.max(initialDims.width, initialDims.height) > 3840) {
            // Cap ultra-high HiDPI displays cleanly at 4K while preserving native orientation
            const aligned = getTierAlignedDimensions(
              SCREEN_RESOLUTION_LADDER[0],
              initialDims.orientation,
            );
            try {
              await track.applyConstraints({
                width: { ideal: aligned.width, max: Math.max(aligned.width, aligned.height) },
                height: { ideal: aligned.height, max: Math.max(aligned.width, aligned.height) },
                frameRate: frameRateConstraint,
              });
            } catch {
              try {
                await track.applyConstraints({ frameRate: frameRateConstraint });
              } catch {
                // Keep native capture constraints
              }
            }
          } else {
            try {
              await track.applyConstraints({ frameRate: frameRateConstraint });
            } catch {
              // Ignore unsupported frameRate constraint
            }
          }
        }
      }
      return stream;
    } catch (err) {
      lastError = err;
      if (
        err instanceof DOMException &&
        (err.name === 'NotAllowedError' || err.name === 'AbortError')
      ) {
        throw err;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Could not start screen sharing on this device.');
}

export function preferHighResVideoCodecs(transceiver: RTCRtpTransceiver): void {
  if (typeof transceiver.setCodecPreferences !== 'function') return;
  try {
    const receiverCaps = RTCRtpReceiver.getCapabilities?.('video')?.codecs ?? [];
    const senderCaps = RTCRtpSender.getCapabilities?.('video')?.codecs ?? [];
    const baseCodecs = receiverCaps.length > 0 ? receiverCaps : senderCaps;
    if (baseCodecs.length === 0) return;

    const isMobile = isLikelyMobileDevice();

    const scoreCodec = (mime: string, sdpFmtpLine = ''): number => {
      const m = mime.toLowerCase();
      if (isMobile) {
        // Prefer hardware-accelerated H264 on mobile to prevent software AV1/VP9 CPU drops to ~221p
        if (m === 'video/h264') {
          return /profile-level-id=(64|4d)/i.test(sdpFmtpLine) ? 100 : 95;
        }
        if (m === 'video/vp9') return 85;
        if (m === 'video/vp8') return 75;
        if (m === 'video/av1') return 60;
      } else {
        if (m === 'video/vp9') return 98;
        if (m === 'video/h264') {
          return /profile-level-id=(64|4d)/i.test(sdpFmtpLine) ? 92 : 82;
        }
        if (m === 'video/av1') return 88;
        if (m === 'video/vp8') return 65;
      }
      if (m === 'video/rtx' || m === 'video/red' || m === 'video/ulpfec') return 50;
      return 10;
    };

    const sorted = [...baseCodecs].sort(
      (a, b) => scoreCodec(b.mimeType, b.sdpFmtpLine) - scoreCodec(a.mimeType, a.sdpFmtpLine),
    );
    transceiver.setCodecPreferences(sorted);
  } catch {
    // Browser may reject custom codec ordering on certain tracks
  }
}

export interface AdaptiveEncodingOptions {
  fps: ScreenShareFps;
  tierIndex: number;
  sourceWidth?: number;
  sourceHeight?: number;
  isScreenShare?: boolean;
}

export async function applyAdaptiveSenderEncoding(
  sender: RTCRtpSender | null | undefined,
  options: AdaptiveEncodingOptions,
): Promise<void> {
  if (!sender || sender.track?.kind !== 'video') return;
  const clampedTier = Math.max(
    0,
    Math.min(SCREEN_RESOLUTION_LADDER.length - 1, options.tierIndex),
  );
  const tier = SCREEN_RESOLUTION_LADDER[clampedTier];
  const trackDims = readTrackDimensions(sender.track);
  const srcW = options.sourceWidth || trackDims?.width || 1920;
  const srcH = options.sourceHeight || trackDims?.height || 1080;
  const srcLongSide = Math.max(srcW, srcH);
  const srcShortSide = Math.min(srcW, srcH);

  // Never upscale; compute scaleResolutionDownBy relative to actual captured size
  let scaleDown = 1;
  if (clampedTier > 0 && srcLongSide > 0 && srcShortSide > 0) {
    const ratioLong = srcLongSide / tier.longSide;
    const ratioShort = srcShortSide / tier.shortSide;
    const computed = Math.max(ratioLong, ratioShort);
    if (computed > 1.05) {
      scaleDown = Number(Math.min(4, computed).toFixed(2));
    }
  }

  // On mobile screen shares, cap target FPS at 60 unless explicitly supported so resolution stays crisp
  let effectiveFps: number = options.fps;
  if (isLikelyMobileDevice() && effectiveFps > 60) {
    effectiveFps = 60;
  }
  if (clampedTier >= 4 && effectiveFps > 30) {
    effectiveFps = 30;
  } else if (clampedTier === 3 && effectiveFps > 60) {
    effectiveFps = 60;
  }

  const maxBitrate = getBitrateForTierAndFps(clampedTier, options.fps);

  try {
    const params = sender.getParameters();
    if (!params.encodings || params.encodings.length === 0) {
      params.encodings = [{}];
    }
    params.encodings[0].maxFramerate = effectiveFps;
    params.encodings[0].maxBitrate = maxBitrate;
    params.encodings[0].scaleResolutionDownBy = scaleDown;
    // Keep crisp text/UI/game sharpness on screen shares instead of blurry 221p scaling
    params.degradationPreference = options.isScreenShare
      ? 'maintain-resolution'
      : 'balanced';
    await sender.setParameters(params);
  } catch {
    try {
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}];
      }
      params.encodings[0].maxFramerate = effectiveFps;
      params.encodings[0].maxBitrate = maxBitrate;
      await sender.setParameters(params);
    } catch {
      // Ignore browser encoding restrictions
    }
  }
}

export async function applyScreenFpsConstraints(
  stream: MediaStream | null,
  fps: ScreenShareFps,
  senders: Array<RTCRtpSender | null | undefined> = [],
  tierIndex = 0,
): Promise<number | null> {
  let actualFps: number | null = null;
  const track = stream?.getVideoTracks()[0];
  if (track) {
    try {
      if ('contentHint' in track) {
        track.contentHint = fps >= 120 ? 'motion' : 'detail';
      }
      if (!isLikelyMobileDevice()) {
        await track.applyConstraints({
          frameRate: { ideal: fps, max: fps },
        });
      }
    } catch {
      // Best effort constraint update without disturbing native screen resolution
    }
    const settings = track.getSettings?.();
    if (settings && typeof settings.frameRate === 'number' && Number.isFinite(settings.frameRate)) {
      actualFps = Math.round(settings.frameRate);
    }
  }

  const dims = readTrackDimensions(track);
  for (const sender of senders) {
    await applyAdaptiveSenderEncoding(sender, {
      fps,
      tierIndex,
      sourceWidth: dims?.width,
      sourceHeight: dims?.height,
      isScreenShare: true,
    });
  }

  return actualFps;
}

export interface AdaptiveQualityState {
  tierIndex: number;
  congestionStreak: number;
  healthyStreak: number;
}

export interface AdaptiveQualityEvalResult {
  nextState: AdaptiveQualityState;
  changed: boolean;
  tier: ResolutionTier;
}

export async function evaluatePeerQualityAndAdapt(
  pc: RTCPeerConnection,
  state: AdaptiveQualityState,
  fps: ScreenShareFps,
  maxTierIndex = 0,
): Promise<AdaptiveQualityEvalResult> {
  const minAllowedTier = Math.max(0, Math.min(SCREEN_RESOLUTION_LADDER.length - 1, maxTierIndex));
  try {
    const stats = await pc.getStats();
    let qualityLimitationReason = 'none';
    let fractionLost = 0;
    let rtt = 0;
    let availableOutgoingBitrate: number | null = null;

    stats.forEach((report) => {
      if (report.type === 'outbound-rtp' && report.kind === 'video') {
        const reason = (report as { qualityLimitationReason?: string }).qualityLimitationReason;
        if (reason) qualityLimitationReason = reason;
      } else if (report.type === 'remote-inbound-rtp' && report.kind === 'video') {
        const lost = (report as { fractionLost?: number }).fractionLost;
        const roundTrip = (report as { roundTripTime?: number }).roundTripTime;
        if (typeof lost === 'number') fractionLost = Math.max(fractionLost, lost);
        if (typeof roundTrip === 'number') rtt = Math.max(rtt, roundTrip);
      } else if (
        report.type === 'candidate-pair' &&
        (report as { state?: string }).state === 'succeeded' &&
        (report as { nominated?: boolean }).nominated !== false
      ) {
        const avail = (report as { availableOutgoingBitrate?: number }).availableOutgoingBitrate;
        const curRtt = (report as { currentRoundTripTime?: number }).currentRoundTripTime;
        if (typeof avail === 'number' && avail > 0) {
          availableOutgoingBitrate = avail;
        }
        if (typeof curRtt === 'number') {
          rtt = Math.max(rtt, curRtt);
        }
      }
    });

    const currentTierBitrate = getBitrateForTierAndFps(state.tierIndex, fps);
    const bandwidthShortfall =
      availableOutgoingBitrate !== null && availableOutgoingBitrate < currentTierBitrate * 0.45;
    const isCongested =
      fractionLost > 0.04 ||
      rtt > 0.35 ||
      qualityLimitationReason === 'bandwidth' ||
      qualityLimitationReason === 'cpu' ||
      bandwidthShortfall;

    if (isCongested) {
      const nextCongestion = state.congestionStreak + 1;
      if (nextCongestion >= 2 && state.tierIndex < SCREEN_RESOLUTION_LADDER.length - 1) {
        const nextTier = state.tierIndex + 1;
        return {
          nextState: { tierIndex: nextTier, congestionStreak: 0, healthyStreak: 0 },
          changed: true,
          tier: SCREEN_RESOLUTION_LADDER[nextTier],
        };
      }
      return {
        nextState: {
          tierIndex: state.tierIndex,
          congestionStreak: nextCongestion,
          healthyStreak: 0,
        },
        changed: false,
        tier: SCREEN_RESOLUTION_LADDER[state.tierIndex],
      };
    }

    // Check recovery back toward higher resolution (up to 4K / native)
    const nextHealthy = state.healthyStreak + 1;
    const targetHigherTier = Math.max(minAllowedTier, state.tierIndex - 1);
    const higherTierBitrate = getBitrateForTierAndFps(targetHigherTier, fps);
    const hasRecoveryHeadroom =
      availableOutgoingBitrate === null || availableOutgoingBitrate >= higherTierBitrate * 0.72;

    if (
      state.tierIndex > minAllowedTier &&
      nextHealthy >= 4 &&
      fractionLost < 0.01 &&
      rtt < 0.18 &&
      qualityLimitationReason === 'none' &&
      hasRecoveryHeadroom
    ) {
      return {
        nextState: { tierIndex: targetHigherTier, congestionStreak: 0, healthyStreak: 0 },
        changed: true,
        tier: SCREEN_RESOLUTION_LADDER[targetHigherTier],
      };
    }

    return {
      nextState: {
        tierIndex: state.tierIndex,
        congestionStreak: 0,
        healthyStreak: nextHealthy,
      },
      changed: false,
      tier: SCREEN_RESOLUTION_LADDER[state.tierIndex],
    };
  } catch {
    return {
      nextState: state,
      changed: false,
      tier: SCREEN_RESOLUTION_LADDER[state.tierIndex],
    };
  }
}

