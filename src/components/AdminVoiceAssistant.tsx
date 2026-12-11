import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  ShieldCheck,
  Square,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import adminVoiceEdgeSource from '../../supabase/functions/admin-voice-ai/index.ts?raw';
import {
  type AdminClientDirective,
  type AdminVoiceTurn,
  AdminVoiceAiError,
  type AdminWorkspaceSnapshotPayload,
  clearAdminVoiceSession,
  fetchAdminVoiceSession,
  type PendingAdminAction,
  resolveAdminPendingAction,
  sendAdminVoiceCommand,
  synthesizeAdminSpeech,
  transcribeAdminAudio,
} from '../services/adminVoiceAiService';

export type VoiceAssistantState = 'idle' | 'listening' | 'thinking' | 'speaking';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

interface AdminVoiceAssistantProps {
  isOpen: boolean;
  adminDisplayName: string;
  adminEmail: string;
  workspaceSnapshot: AdminWorkspaceSnapshotPayload;
  onClose: () => void;
  onApplyDirective: (directive: AdminClientDirective) => Promise<void> | void;
}

const QUICK_ADMIN_COMMANDS = [
  'Summarize community activity today',
  'Check website stats and online users',
  'Summarize reported posts and pending moderation',
  'Analyze recent feed activity',
  'Check website status',
  'Draft a community announcement',
] as const;

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = window.atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return window.btoa(binary);
}

interface VoiceOrbCanvasProps {
  state: VoiceAssistantState;
  audioLevelRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
  isMicMuted: boolean;
  onOrbClick: () => void;
  compact?: boolean;
}

function VoiceOrbCanvas({
  state,
  audioLevelRef,
  reducedMotion,
  isMicMuted,
  onOrbClick,
  compact = false,
}: VoiceOrbCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<VoiceAssistantState>(state);
  const mutedRef = useRef<boolean>(isMicMuted);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    mutedRef.current = isMicMuted;
  }, [isMicMuted]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let smoothedLevel = 0;
    let phase = 0;

    const size = compact ? 180 : 280;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    const draw = () => {
      const activeState = stateRef.current;
      const targetLevel = mutedRef.current && activeState === 'listening' ? 0.02 : audioLevelRef.current;
      smoothedLevel += (targetLevel - smoothedLevel) * 0.22;
      phase += reducedMotion ? 0.008 : activeState === 'thinking' ? 0.055 : activeState === 'speaking' ? 0.045 : 0.022;

      ctx.clearRect(0, 0, size, size);
      const cx = size / 2;
      const cy = size / 2;
      const baseRadius = compact ? 42 : 66;
      const dynamicGain =
        activeState === 'listening' || activeState === 'speaking'
          ? smoothedLevel * (compact ? 22 : 34)
          : Math.sin(phase) * (compact ? 2.5 : 4);
      const coreRadius = baseRadius + dynamicGain;

      // Palette keyed to state (ONEWALL crimson, obsidian, emerald)
      const primaryRgb =
        activeState === 'listening'
          ? '16, 185, 129'
          : activeState === 'speaking'
            ? '244, 63, 94'
            : activeState === 'thinking'
              ? '245, 158, 11'
              : '190, 18, 60';

      const secondaryRgb =
        activeState === 'listening'
          ? '52, 211, 153'
          : activeState === 'speaking'
            ? '16, 185, 129'
            : activeState === 'thinking'
              ? '251, 191, 36'
              : '136, 19, 55';

      // Outer ambient halo
      const haloGrad = ctx.createRadialGradient(cx, cy, coreRadius * 0.35, cx, cy, size * 0.49);
      haloGrad.addColorStop(0, `rgba(${primaryRgb}, 0.38)`);
      haloGrad.addColorStop(0.55, `rgba(${secondaryRgb}, 0.14)`);
      haloGrad.addColorStop(1, 'rgba(9, 7, 11, 0)');
      ctx.fillStyle = haloGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.49, 0, Math.PI * 2);
      ctx.fill();

      // Acoustic waveform ring
      const ringPoints = 96;
      ctx.beginPath();
      for (let i = 0; i <= ringPoints; i += 1) {
        const theta = (i / ringPoints) * Math.PI * 2;
        const amp =
          activeState === 'listening' || activeState === 'speaking'
            ? (0.04 + smoothedLevel * 0.24) * baseRadius
            : activeState === 'thinking'
              ? 3.2
              : 1.4;
        const wave =
          Math.sin(theta * 5 + phase * 2.1) * amp * 0.55 +
          Math.cos(theta * 9 - phase * 1.6) * amp * 0.45;
        const r = coreRadius + (compact ? 11 : 16) + wave;
        const x = cx + Math.cos(theta) * r;
        const y = cy + Math.sin(theta) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = `rgba(${primaryRgb}, 0.72)`;
      ctx.lineWidth = compact ? 1.5 : 2;
      ctx.stroke();

      // Precision orbital arc
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(phase * (activeState === 'thinking' ? 1.9 : 0.6));
      ctx.beginPath();
      ctx.arc(0, 0, coreRadius + (compact ? 19 : 29), 0.15, Math.PI * 1.15);
      ctx.strokeStyle = `rgba(${secondaryRgb}, 0.5)`;
      ctx.lineWidth = 1.25;
      ctx.stroke();

      ctx.rotate(Math.PI);
      ctx.beginPath();
      ctx.arc(0, 0, coreRadius + (compact ? 23 : 35), 0.25, Math.PI * 0.85);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();

      // Inner obsidian-energy orb core
      const coreGrad = ctx.createRadialGradient(
        cx - coreRadius * 0.28,
        cy - coreRadius * 0.28,
        coreRadius * 0.1,
        cx,
        cy,
        coreRadius,
      );
      coreGrad.addColorStop(0, `rgba(255, 255, 255, 0.9)`);
      coreGrad.addColorStop(0.24, `rgba(${primaryRgb}, 0.92)`);
      coreGrad.addColorStop(0.75, `rgba(${secondaryRgb}, 0.82)`);
      coreGrad.addColorStop(1, 'rgba(24, 10, 18, 0.96)');

      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, coreRadius, 0, Math.PI * 2);
      ctx.fill();

      // Fine specular rim
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, coreRadius - 0.6, 0, Math.PI * 2);
      ctx.stroke();

      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [audioLevelRef, compact, reducedMotion]);

  const dim = compact ? 180 : 280;

  return (
    <button
      type="button"
      onClick={onOrbClick}
      aria-label={
        state === 'speaking'
          ? 'Interrupt assistant speech'
          : state === 'listening'
            ? 'Stop listening and send'
            : 'Activate voice microphone'
      }
      className="relative group flex items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 cursor-pointer"
      style={{ width: dim, height: dim }}
    >
      <canvas
        ref={canvasRef}
        style={{ width: dim, height: dim }}
        className="block rounded-full transition-transform duration-200 group-hover:scale-[1.02] group-active:scale-[0.98]"
      />
      <span className="sr-only">ONEWALL AI Voice Orb</span>
    </button>
  );
}

export function AdminVoiceAssistant({
  isOpen,
  adminDisplayName,
  adminEmail,
  workspaceSnapshot,
  onClose,
  onApplyDirective,
}: AdminVoiceAssistantProps) {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [assistantState, setAssistantState] = useState<VoiceAssistantState>('idle');
  const [turns, setTurns] = useState<AdminVoiceTurn[]>([]);
  const [pendingActions, setPendingActions] = useState<PendingAdminAction[]>([]);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [textInput, setTextInput] = useState('');
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [isVoiceOutputEnabled, setIsVoiceOutputEnabled] = useState(true);
  const [isLoadingSession, setIsLoadingSession] = useState(false);
  const [isConfirmingId, setIsConfirmingId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [geminiConfigured, setGeminiConfigured] = useState(true);
  const [isVoiceEdgeMissing, setIsVoiceEdgeMissing] = useState(false);
  const [copiedVoiceCode, setCopiedVoiceCode] = useState(false);
  const [listeningSeconds, setListeningSeconds] = useState(0);

  const audioLevelRef = useRef(0);
  const transcriptScrollRef = useRef<HTMLDivElement | null>(null);
  const textInputRef = useRef<HTMLInputElement | null>(null);
  const snapshotRef = useRef(workspaceSnapshot);
  const pendingActionsRef = useRef(pendingActions);
  const isVoiceOutputEnabledRef = useRef(isVoiceOutputEnabled);

  // Audio & speech refs for cleanup and instant barge-in interruption
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const micAnalyserCtxRef = useRef<AudioContext | null>(null);
  const micAnalyserRafRef = useRef<number>(0);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const commandAbortRef = useRef<AbortController | null>(null);
  const ttsAudioCtxRef = useRef<AudioContext | null>(null);
  const ttsSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const ttsAnalyserRafRef = useRef<number>(0);
  const speechSynthPulseTimerRef = useRef<number>(0);
  const lastSubmittedFinalRef = useRef('');

  useEffect(() => {
    snapshotRef.current = workspaceSnapshot;
  }, [workspaceSnapshot]);

  useEffect(() => {
    pendingActionsRef.current = pendingActions;
  }, [pendingActions]);

  useEffect(() => {
    isVoiceOutputEnabledRef.current = isVoiceOutputEnabled;
  }, [isVoiceOutputEnabled]);

  const stopMicCapture = useCallback((cancelOnly = true) => {
    if (micAnalyserRafRef.current) {
      window.cancelAnimationFrame(micAnalyserRafRef.current);
      micAnalyserRafRef.current = 0;
    }
    if (recognitionRef.current) {
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        if (cancelOnly) rec.abort();
        else rec.stop();
      } catch {
        // Ignore
      }
    }
    if (mediaRecorderRef.current) {
      const mr = mediaRecorderRef.current;
      mediaRecorderRef.current = null;
      try {
        if (mr.state !== 'inactive') {
          if (cancelOnly) {
            mr.ondataavailable = null;
            mr.onstop = null;
          }
          mr.stop();
        }
      } catch {
        // Ignore
      }
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    if (micAnalyserCtxRef.current) {
      void micAnalyserCtxRef.current.close().catch(() => {});
      micAnalyserCtxRef.current = null;
    }
    audioLevelRef.current = 0;
  }, []);

  const interruptSpeech = useCallback(() => {
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (ttsAnalyserRafRef.current) {
      window.cancelAnimationFrame(ttsAnalyserRafRef.current);
      ttsAnalyserRafRef.current = 0;
    }
    if (speechSynthPulseTimerRef.current) {
      window.clearInterval(speechSynthPulseTimerRef.current);
      speechSynthPulseTimerRef.current = 0;
    }
    if (ttsSourceRef.current) {
      try {
        ttsSourceRef.current.onended = null;
        ttsSourceRef.current.stop();
      } catch {
        // Ignore
      }
      ttsSourceRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
    audioLevelRef.current = 0;
    setAssistantState((prev) => (prev === 'speaking' ? 'idle' : prev));
  }, []);

  const handleCloseAssistant = useCallback(() => {
    stopMicCapture(true);
    interruptSpeech();
    if (commandAbortRef.current) {
      commandAbortRef.current.abort();
      commandAbortRef.current = null;
    }
    setInterimTranscript('');
    setAssistantState('idle');
    onClose();
  }, [interruptSpeech, onClose, stopMicCapture]);

  // Load verified admin session on open
  useEffect(() => {
    if (!isOpen) {
      stopMicCapture(true);
      interruptSpeech();
      return;
    }

    let cancelled = false;
    setIsLoadingSession(true);
    setErrorBanner(null);
    setIsVoiceEdgeMissing(false);

    void fetchAdminVoiceSession()
      .then((data) => {
        if (cancelled) return;
        setTurns(data.history || []);
        setPendingActions(data.pendingActions || []);
        setGeminiConfigured(data.geminiConfigured);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof AdminVoiceAiError && err.code === 'NOT_DEPLOYED') {
          setIsVoiceEdgeMissing(true);
        }
        setErrorBanner(
          err instanceof Error ? err.message : 'Unable to initialize Admin Voice session.',
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoadingSession(false);
      });

    return () => {
      cancelled = true;
    };
  }, [interruptSpeech, isOpen, stopMicCapture]);

  // Escape key closes assistant
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleCloseAssistant();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCloseAssistant, isOpen]);

  // Listening timer
  useEffect(() => {
    if (assistantState !== 'listening') {
      setListeningSeconds(0);
      return;
    }
    const id = window.setInterval(() => {
      setListeningSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [assistantState]);

  // Auto-scroll transcript
  useEffect(() => {
    const el = transcriptScrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [turns, pendingActions, assistantState, interimTranscript]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopMicCapture(true);
      interruptSpeech();
      if (ttsAudioCtxRef.current) {
        void ttsAudioCtxRef.current.close().catch(() => {});
        ttsAudioCtxRef.current = null;
      }
    };
  }, [interruptSpeech, stopMicCapture]);

  const speakResponse = useCallback(
    async (text: string) => {
      const clean = text.trim();
      if (!clean || !isVoiceOutputEnabledRef.current) {
        setAssistantState('idle');
        return;
      }

      interruptSpeech();
      setAssistantState('speaking');

      const controller = new AbortController();
      ttsAbortRef.current = controller;

      try {
        const { audioBase64 } = await synthesizeAdminSpeech({
          text: clean,
          voiceName: 'Kore',
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        const wavBytes = base64ToUint8Array(audioBase64);
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!ttsAudioCtxRef.current || ttsAudioCtxRef.current.state === 'closed') {
          ttsAudioCtxRef.current = new AudioCtx();
        }
        const ctx = ttsAudioCtxRef.current;
        if (ctx.state === 'suspended') {
          await ctx.resume();
        }

        const wavCopy = new Uint8Array(wavBytes.length);
        wavCopy.set(wavBytes);
        const audioBuffer = await ctx.decodeAudioData(wavCopy.buffer);
        if (controller.signal.aborted) return;

        const source = ctx.createBufferSource();
        source.buffer = audioBuffer;
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        source.connect(analyser);
        analyser.connect(ctx.destination);
        ttsSourceRef.current = source;

        const freqData = new Uint8Array(analyser.frequencyBinCount);
        const updateAmplitude = () => {
          if (!ttsSourceRef.current) return;
          analyser.getByteFrequencyData(freqData);
          let sum = 0;
          for (let i = 0; i < freqData.length; i += 1) {
            sum += freqData[i];
          }
          const avg = sum / Math.max(1, freqData.length);
          audioLevelRef.current = Math.min(1, avg / 110);
          ttsAnalyserRafRef.current = window.requestAnimationFrame(updateAmplitude);
        };

        source.onended = () => {
          if (ttsSourceRef.current === source) {
            ttsSourceRef.current = null;
          }
          if (ttsAnalyserRafRef.current) {
            window.cancelAnimationFrame(ttsAnalyserRafRef.current);
            ttsAnalyserRafRef.current = 0;
          }
          audioLevelRef.current = 0;
          setAssistantState((prev) => (prev === 'speaking' ? 'idle' : prev));
        };

        source.start(0);
        ttsAnalyserRafRef.current = window.requestAnimationFrame(updateAmplitude);
      } catch (err) {
        if (controller.signal.aborted) return;
        // Clean Web Speech API fallback if server TTS is unavailable
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          try {
            const utter = new SpeechSynthesisUtterance(
              clean.replace(/[*_`#>|]/g, ' ').slice(0, 1200),
            );
            utter.rate = 1.02;
            utter.onstart = () => {
              speechSynthPulseTimerRef.current = window.setInterval(() => {
                audioLevelRef.current = 0.25 + Math.random() * 0.45;
              }, 90);
            };
            utter.onend = () => {
              if (speechSynthPulseTimerRef.current) {
                window.clearInterval(speechSynthPulseTimerRef.current);
                speechSynthPulseTimerRef.current = 0;
              }
              audioLevelRef.current = 0;
              setAssistantState((prev) => (prev === 'speaking' ? 'idle' : prev));
            };
            utter.onerror = () => {
              if (speechSynthPulseTimerRef.current) {
                window.clearInterval(speechSynthPulseTimerRef.current);
                speechSynthPulseTimerRef.current = 0;
              }
              audioLevelRef.current = 0;
              setAssistantState('idle');
            };
            window.speechSynthesis.speak(utter);
            return;
          } catch {
            // Fall through to idle
          }
        }
        if (err instanceof Error && err.name !== 'AbortError') {
          setAssistantState('idle');
        }
      }
    },
    [interruptSpeech],
  );

  const handleConfirmDecision = useCallback(
    async (confirmationId: string, decision: 'confirm' | 'cancel') => {
      if (isConfirmingId) return;
      setIsConfirmingId(confirmationId);
      setErrorBanner(null);
      interruptSpeech();

      try {
        const res = await resolveAdminPendingAction({ confirmationId, decision });
        setPendingActions((prev) => prev.filter((p) => p.confirmationId !== confirmationId));

        if (res.clientDirective) {
          await onApplyDirective(res.clientDirective);
        }

        const feedbackTurn: AdminVoiceTurn = {
          id: `turn-confirm-${Date.now()}`,
          role: 'model',
          text: res.message,
          createdAt: new Date().toISOString(),
        };
        setTurns((prev) => [...prev, feedbackTurn]);
        void speakResponse(res.message);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to process action confirmation.';
        setErrorBanner(msg);
      } finally {
        setIsConfirmingId(null);
      }
    },
    [interruptSpeech, isConfirmingId, onApplyDirective, speakResponse],
  );

  const submitAdminCommand = useCallback(
    async (rawText: string) => {
      const clean = rawText.trim();
      if (!clean) return;

      interruptSpeech();
      setErrorBanner(null);
      setInterimTranscript('');

      // Check quick voice confirmation when a single pending confirmation is active
      const activePending = pendingActionsRef.current;
      if (activePending.length === 1) {
        const lower = clean.toLowerCase().replace(/[.!?]+$/g, '').trim();
        if (
          lower === 'confirm' ||
          lower === 'yes confirm' ||
          lower === 'confirm and execute' ||
          lower === 'proceed' ||
          lower === 'yes proceed'
        ) {
          const userTurn: AdminVoiceTurn = {
            id: `turn-u-${Date.now()}`,
            role: 'user',
            text: clean,
            createdAt: new Date().toISOString(),
          };
          setTurns((prev) => [...prev, userTurn]);
          await handleConfirmDecision(activePending[0].confirmationId, 'confirm');
          return;
        }
        if (lower === 'cancel' || lower === 'abort' || lower === 'never mind' || lower === 'no cancel') {
          const userTurn: AdminVoiceTurn = {
            id: `turn-u-${Date.now()}`,
            role: 'user',
            text: clean,
            createdAt: new Date().toISOString(),
          };
          setTurns((prev) => [...prev, userTurn]);
          await handleConfirmDecision(activePending[0].confirmationId, 'cancel');
          return;
        }
      }

      const optimisticTurn: AdminVoiceTurn = {
        id: `turn-u-${Date.now()}`,
        role: 'user',
        text: clean,
        createdAt: new Date().toISOString(),
      };
      setTurns((prev) => [...prev, optimisticTurn]);
      setAssistantState('thinking');

      if (commandAbortRef.current) {
        commandAbortRef.current.abort();
      }
      const controller = new AbortController();
      commandAbortRef.current = controller;

      try {
        const result = await sendAdminVoiceCommand({
          message: clean,
          workspaceSnapshot: snapshotRef.current,
          signal: controller.signal,
        });

        if (controller.signal.aborted) return;

        const modelTurn: AdminVoiceTurn = {
          id: `turn-m-${Date.now()}`,
          role: 'model',
          text: result.reply,
          createdAt: new Date().toISOString(),
          toolsUsed: result.toolsUsed,
        };
        setTurns((prev) => [...prev, modelTurn]);
        setPendingActions(result.pendingActions || []);

        if (Array.isArray(result.clientDirectives)) {
          for (const directive of result.clientDirectives) {
            await onApplyDirective(directive);
            if (directive.type === 'navigate' && directive.closeVoiceOverlay === true) {
              handleCloseAssistant();
              return;
            }
          }
        }

        void speakResponse(result.reply);
      } catch (err) {
        if (controller.signal.aborted) return;
        const msg = err instanceof Error ? err.message : 'Unable to reach ONEWALL AI Voice.';
        setErrorBanner(msg);
        setAssistantState('idle');
      }
    },
    [handleCloseAssistant, handleConfirmDecision, interruptSpeech, onApplyDirective, speakResponse],
  );

  const startListening = useCallback(async () => {
    if (assistantState === 'thinking') return;
    interruptSpeech();
    setErrorBanner(null);
    setInterimTranscript('');
    lastSubmittedFinalRef.current = '';
    setIsMicMuted(false);

    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;

      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      micAnalyserCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);

      const timeData = new Uint8Array(analyser.fftSize);
      const tickMicLevel = () => {
        if (!micAnalyserCtxRef.current) return;
        analyser.getByteTimeDomainData(timeData);
        let sumSq = 0;
        for (let i = 0; i < timeData.length; i += 1) {
          const v = (timeData[i] - 128) / 128;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / timeData.length);
        audioLevelRef.current = Math.min(1, rms * 3.8);
        micAnalyserRafRef.current = window.requestAnimationFrame(tickMicLevel);
      };
      micAnalyserRafRef.current = window.requestAnimationFrame(tickMicLevel);
    } catch {
      setErrorBanner('Microphone access was denied. You can still type commands below.');
      setAssistantState('idle');
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const SpeechRecCtor = win.SpeechRecognition || win.webkitSpeechRecognition;

    setAssistantState('listening');

    if (SpeechRecCtor) {
      try {
        const recognition = new SpeechRecCtor();
        recognition.continuous = false;
        recognition.interimResults = true;
        recognition.lang = 'en-US';
        recognitionRef.current = recognition;

        let capturedFinal = '';

        recognition.onresult = (event) => {
          let interim = '';
          let finalPart = '';
          for (let i = event.resultIndex; i < event.results.length; i += 1) {
            const res = event.results[i];
            const piece = res[0]?.transcript ?? '';
            if (res.isFinal) finalPart += piece;
            else interim += piece;
          }
          if (finalPart) {
            capturedFinal = `${capturedFinal} ${finalPart}`.trim();
          }
          setInterimTranscript((capturedFinal || interim).trim());
        };

        recognition.onerror = (ev) => {
          const code = ev.error || '';
          stopMicCapture(true);
          if (code === 'no-speech') {
            setAssistantState('idle');
            setInterimTranscript('');
            return;
          }
          if (code === 'not-allowed' || code === 'service-not-allowed') {
            setErrorBanner('Browser speech permission denied. Use the text input or allow microphone access.');
          }
          setAssistantState('idle');
        };

        recognition.onend = () => {
          const finalText = capturedFinal.trim();
          stopMicCapture(true);
          if (finalText && finalText !== lastSubmittedFinalRef.current) {
            lastSubmittedFinalRef.current = finalText;
            void submitAdminCommand(finalText);
          } else {
            setAssistantState((prev) => (prev === 'listening' ? 'idle' : prev));
            setInterimTranscript('');
          }
        };

        recognition.start();
        return;
      } catch {
        // Fall through to MediaRecorder + Gemini server transcription
      }
    }

    // Fallback: MediaRecorder -> Supabase Edge Function admin-voice-ai transcribe (gemini-3.5-transcribe)
    try {
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      recordedChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const chunks = recordedChunksRef.current;
        recordedChunksRef.current = [];
        const actualMime = recorder.mimeType || mimeType || 'audio/webm';
        stopMicCapture(true);
        if (chunks.length === 0) {
          setAssistantState('idle');
          return;
        }
        const blob = new Blob(chunks, { type: actualMime });
        if (blob.size < 600) {
          setAssistantState('idle');
          return;
        }
        setAssistantState('thinking');
        void blob
          .arrayBuffer()
          .then((buf) =>
            transcribeAdminAudio({
              audioBase64: arrayBufferToBase64(buf),
              mimeType: actualMime,
            }),
          )
          .then(({ transcript }) => {
            if (transcript.trim()) {
              void submitAdminCommand(transcript.trim());
            } else {
              setAssistantState('idle');
            }
          })
          .catch((err) => {
            setErrorBanner(
              err instanceof Error ? err.message : 'Audio transcription failed.',
            );
            setAssistantState('idle');
          });
      };

      recorder.start();
    } catch {
      stopMicCapture(true);
      setAssistantState('idle');
      setErrorBanner('Live microphone recording is unsupported on this browser. Please type your command.');
    }
  }, [assistantState, interruptSpeech, stopMicCapture, submitAdminCommand]);

  const stopListeningAndSubmit = useCallback(() => {
    if (assistantState !== 'listening') return;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
        return;
      } catch {
        // Fallback below
      }
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
        return;
      } catch {
        // Fallback below
      }
    }
    stopMicCapture(true);
    setAssistantState('idle');
  }, [assistantState, stopMicCapture]);

  const handleToggleMuteMic = useCallback(() => {
    const nextMuted = !isMicMuted;
    setIsMicMuted(nextMuted);
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getAudioTracks()) {
        track.enabled = !nextMuted;
      }
    }
  }, [isMicMuted]);

  const handleOrbClick = useCallback(() => {
    if (assistantState === 'speaking') {
      interruptSpeech();
      return;
    }
    if (assistantState === 'listening') {
      stopListeningAndSubmit();
      return;
    }
    if (assistantState === 'idle') {
      void startListening();
    }
  }, [assistantState, interruptSpeech, startListening, stopListeningAndSubmit]);

  const handleClearSession = useCallback(async () => {
    interruptSpeech();
    stopMicCapture(true);
    try {
      await clearAdminVoiceSession();
      setTurns([]);
      setPendingActions([]);
      setErrorBanner(null);
      setAssistantState('idle');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not reset session.');
    }
  }, [interruptSpeech, stopMicCapture]);

  const stateDisplay = useMemo(() => {
    switch (assistantState) {
      case 'listening':
        return {
          label: isMicMuted ? 'Mic Muted' : 'Listening',
          dot: isMicMuted ? 'bg-amber-400' : 'bg-emerald-400 ring-2 ring-emerald-400/35',
          hint: isMicMuted
            ? 'Microphone muted. Unmute to continue speaking.'
            : 'Speak naturally — tap the orb or Stop when finished.',
        };
      case 'thinking':
        return {
          label: 'Thinking',
          dot: 'bg-amber-400 ring-2 ring-amber-400/35',
          hint: 'Verifying admin tools and inspecting live OneWall data...',
        };
      case 'speaking':
        return {
          label: 'Speaking',
          dot: 'bg-rose-400 ring-2 ring-rose-400/35',
          hint: 'Tap Interrupt or start typing to cut in at any time.',
        };
      default:
        return {
          label: 'Idle',
          dot: 'bg-zinc-400',
          hint: 'Tap the orb or microphone to start a voice command.',
        };
    }
  }, [assistantState, isMicMuted]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="admin-voice-assistant-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[70] h-[100dvh] w-full bg-[#09070B] text-zinc-100 flex flex-col overflow-hidden select-none"
          role="dialog"
          aria-modal="true"
          aria-label="ONEWALL Admin Voice Assistant"
        >
          {/* Ambient radial stage backdrop */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden"
          >
            <div className="absolute -top-32 left-1/3 w-[560px] h-[560px] rounded-full bg-[#881337]/20 blur-[140px]" />
            <div className="absolute -bottom-32 right-1/4 w-[480px] h-[480px] rounded-full bg-emerald-500/10 blur-[130px]" />
          </div>

          {/* Top Bar */}
          <header className="relative z-10 shrink-0 px-4 sm:px-6 py-3 border-b border-white/10 bg-black/40 backdrop-blur-md flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#881337] to-emerald-600/80 border border-white/15 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4 text-white" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm sm:text-base font-bold tracking-tight text-white truncate">
                    ONEWALL AI Admin Voice
                  </h2>
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-white/10 border border-white/10 text-[11px] font-mono text-zinc-200 tabular-nums shrink-0">
                    <span className={`w-1.5 h-1.5 rounded-full ${stateDisplay.dot}`} />
                    <span>{stateDisplay.label}</span>
                    {assistantState === 'listening' && !isMicMuted && (
                      <span className="text-emerald-300">
                        {Math.floor(listeningSeconds / 60)}:
                        {String(listeningSeconds % 60).padStart(2, '0')}
                      </span>
                    )}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 truncate">
                  Verified Admin: {adminDisplayName} ({adminEmail})
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const next = !isVoiceOutputEnabled;
                  setIsVoiceOutputEnabled(next);
                  if (!next) interruptSpeech();
                }}
                title={isVoiceOutputEnabled ? 'Mute AI voice output' : 'Enable AI voice output'}
                aria-label={isVoiceOutputEnabled ? 'Mute AI voice output' : 'Enable AI voice output'}
                className="min-h-[38px] px-2.5 sm:px-3 rounded-xl bg-white/8 hover:bg-white/14 border border-white/12 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                {isVoiceOutputEnabled ? (
                  <Volume2 className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                ) : (
                  <VolumeX className="w-4 h-4 text-zinc-400" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">
                  {isVoiceOutputEnabled ? 'Voice On' : 'Voice Muted'}
                </span>
              </button>

              {turns.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleClearSession()}
                  title="Clear session transcript"
                  aria-label="Clear session transcript"
                  className="min-h-[38px] px-2.5 sm:px-3 rounded-xl bg-white/8 hover:bg-white/14 border border-white/12 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Reset</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleCloseAssistant}
                aria-label="Close voice assistant"
                className="min-h-[38px] px-3 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/30 text-xs font-semibold text-rose-100 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" aria-hidden="true" />
                <span className="hidden sm:inline">Close</span>
              </button>
            </div>
          </header>

          {/* Main Responsive Split Viewport */}
          <div className="relative z-10 flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
            {/* Left / Top Stage: Futuristic Orb + Live Voice Controls */}
            <section className="shrink-0 lg:flex-1 flex flex-col items-center justify-center px-4 py-3 sm:py-6 lg:p-8 border-b lg:border-b-0 lg:border-r border-white/10">
              <div className="hidden lg:block">
                <VoiceOrbCanvas
                  state={assistantState}
                  audioLevelRef={audioLevelRef}
                  reducedMotion={prefersReducedMotion}
                  isMicMuted={isMicMuted}
                  onOrbClick={handleOrbClick}
                />
              </div>
              <div className="lg:hidden">
                <VoiceOrbCanvas
                  state={assistantState}
                  audioLevelRef={audioLevelRef}
                  reducedMotion={prefersReducedMotion}
                  isMicMuted={isMicMuted}
                  onOrbClick={handleOrbClick}
                  compact
                />
              </div>

              <div className="mt-2 sm:mt-4 text-center max-w-md space-y-1.5">
                <p className="text-xs sm:text-sm font-medium text-zinc-300 min-h-[20px]">
                  {interimTranscript ? `“${interimTranscript}”` : stateDisplay.hint}
                </p>
                {!geminiConfigured && (
                  <p className="text-xs text-amber-300 bg-amber-500/15 border border-amber-400/30 rounded-lg px-3 py-1.5">
                    Supabase Edge Function secret AI_API_KEY is missing. Add AI_API_KEY under Edge Functions → Secrets in your Supabase Dashboard.
                  </p>
                )}
              </div>

              {/* Primary Voice Action Controls */}
              <div className="mt-3 sm:mt-5 flex flex-wrap items-center justify-center gap-2.5">
                {assistantState === 'listening' ? (
                  <button
                    type="button"
                    onClick={stopListeningAndSubmit}
                    className="min-h-[44px] px-5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-lg cursor-pointer transition-colors"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    <span>Finish &amp; Send</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={assistantState === 'thinking'}
                    onClick={() => void startListening()}
                    className="min-h-[44px] px-5 rounded-full bg-[#881337] hover:bg-[#9F1239] disabled:opacity-50 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 border border-rose-300/25 shadow-lg cursor-pointer transition-colors"
                  >
                    {assistantState === 'thinking' ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Mic className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>{assistantState === 'thinking' ? 'Thinking...' : 'Start Voice'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleToggleMuteMic}
                  className={`min-h-[44px] px-4 rounded-full border text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors ${
                    isMicMuted
                      ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                      : 'bg-white/8 hover:bg-white/14 border-white/15 text-zinc-200'
                  }`}
                >
                  {isMicMuted ? (
                    <>
                      <MicOff className="w-4 h-4" aria-hidden="true" />
                      <span>Mic Muted</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-4 h-4" aria-hidden="true" />
                      <span>Mute Mic</span>
                    </>
                  )}
                </button>

                {assistantState === 'speaking' && (
                  <button
                    type="button"
                    onClick={interruptSpeech}
                    className="min-h-[44px] px-4 rounded-full bg-rose-500/25 hover:bg-rose-500/35 border border-rose-400/40 text-rose-100 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    <span>Interrupt</span>
                  </button>
                )}
              </div>

              {/* Desktop Quick Voice Command Suggestions */}
              <div className="hidden lg:flex flex-wrap justify-center gap-1.5 mt-6 max-w-lg">
                {QUICK_ADMIN_COMMANDS.map((cmd) => (
                  <button
                    key={cmd}
                    type="button"
                    disabled={assistantState === 'thinking'}
                    onClick={() => void submitAdminCommand(cmd)}
                    className="px-3 py-1.5 rounded-lg bg-white/6 hover:bg-white/12 border border-white/10 text-[11px] font-medium text-zinc-300 cursor-pointer transition-colors disabled:opacity-50"
                  >
                    {cmd}
                  </button>
                ))}
              </div>
            </section>

            {/* Right / Bottom Stage: Transcript + Confirmation Cards + Text Fallback */}
            <aside className="flex-1 lg:flex-none lg:w-[460px] xl:w-[500px] min-h-0 flex flex-col bg-black/35">
              <div className="px-4 py-2.5 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                  Admin Operations Transcript
                </span>
                <span className="text-[11px] font-mono text-zinc-500 tabular-nums">
                  {turns.length} turns
                </span>
              </div>

              {/* Scrollable Conversation & Pending Confirmation Queue */}
              <div
                ref={transcriptScrollRef}
                className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-3 select-text"
              >
                {isLoadingSession ? (
                  <div className="flex items-center gap-2 text-xs text-zinc-400 py-8 justify-center">
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Verifying admin AI session...</span>
                  </div>
                ) : turns.length === 0 ? (
                  <div className="py-6 space-y-3">
                    <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                      Ask for community summaries, live platform statistics, online members, reported posts, feed analytics, announcement drafts, search queries, or dashboard navigation.
                    </p>
                    <div className="grid grid-cols-1 gap-1.5 lg:hidden">
                      {QUICK_ADMIN_COMMANDS.slice(0, 4).map((cmd) => (
                        <button
                          key={cmd}
                          type="button"
                          onClick={() => void submitAdminCommand(cmd)}
                          className="text-left px-3 py-2 rounded-xl bg-white/7 hover:bg-white/12 border border-white/10 text-xs text-zinc-200 cursor-pointer"
                        >
                          {cmd}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  turns.map((turn) => (
                    <div
                      key={turn.id}
                      className={`flex flex-col ${
                        turn.role === 'user' ? 'items-end' : 'items-start'
                      }`}
                    >
                      <div
                        className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words ${
                          turn.role === 'user'
                            ? 'bg-[#881337] text-white rounded-br-sm border border-rose-300/20'
                            : 'bg-zinc-900/95 text-zinc-100 rounded-bl-sm border border-white/10'
                        }`}
                      >
                        {turn.text}
                      </div>
                      {turn.toolsUsed && turn.toolsUsed.length > 0 && (
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          {turn.toolsUsed.map((toolName) => (
                            <span
                              key={toolName}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/12 border border-emerald-400/25 text-[10px] font-mono text-emerald-300"
                            >
                              <Wrench className="w-2.5 h-2.5" aria-hidden="true" />
                              <span>{toolName}</span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}

                {assistantState === 'thinking' && (
                  <div className="flex items-center gap-2 text-xs text-zinc-400">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" aria-hidden="true" />
                    <span>Running verified admin tools...</span>
                  </div>
                )}

                {/* Pending Confirmation Cards for Destructive / Public Actions */}
                {pendingActions.map((pending) => {
                  const busy = isConfirmingId === pending.confirmationId;
                  return (
                    <div
                      key={pending.confirmationId}
                      className="p-3.5 rounded-2xl bg-amber-950/35 border border-amber-400/40 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <AlertTriangle
                            className="w-4 h-4 text-amber-400 shrink-0"
                            aria-hidden="true"
                          />
                          <p className="text-xs sm:text-sm font-bold text-amber-100 break-words">
                            {pending.title}
                          </p>
                        </div>
                        <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/30 text-[10px] font-mono uppercase text-amber-200 shrink-0">
                          {pending.riskLevel} risk
                        </span>
                      </div>

                      <p className="text-xs text-zinc-200 leading-relaxed break-words">
                        {pending.summary}
                      </p>

                      <p className="text-[10px] font-mono text-amber-300/80">
                        Permission: {pending.permission} · Say “Confirm” or tap Confirm below
                      </p>

                      <div className="flex items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleConfirmDecision(pending.confirmationId, 'confirm')}
                          className="min-h-[36px] px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-zinc-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          {busy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>Confirm &amp; Execute</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleConfirmDecision(pending.confirmationId, 'cancel')}
                          className="min-h-[36px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-zinc-200 text-xs font-semibold cursor-pointer transition-colors"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  );
                })}

                {isVoiceEdgeMissing && (
                  <div className="p-3.5 rounded-2xl bg-amber-950/50 border border-amber-400/40 space-y-2.5 text-xs text-amber-100">
                    <div className="flex items-start gap-2">
                      <Code2 className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
                      <div>
                        <p className="font-bold">Deploy <code className="font-mono">admin-voice-ai</code> in Supabase Dashboard</p>
                        <p className="text-amber-200/85 mt-0.5 leading-relaxed">
                          Create an Edge Function named <code className="font-mono font-bold">admin-voice-ai</code> in Supabase Dashboard, paste the code below, and deploy. It automatically uses your existing <code className="font-mono font-bold">AI_API_KEY</code> secret.
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(adminVoiceEdgeSource).then(() => {
                            setCopiedVoiceCode(true);
                            window.setTimeout(() => setCopiedVoiceCode(false), 2200);
                          });
                        }}
                        className="min-h-[34px] px-3 rounded-xl bg-white text-zinc-950 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedVoiceCode ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>{copiedVoiceCode ? 'Copied index.ts' : 'Copy admin-voice-ai Code'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsVoiceEdgeMissing(false);
                          setErrorBanner(null);
                          void fetchAdminVoiceSession()
                            .then((data) => {
                              setTurns(data.history || []);
                              setPendingActions(data.pendingActions || []);
                              setGeminiConfigured(data.geminiConfigured);
                            })
                            .catch((e) => {
                              if (e instanceof AdminVoiceAiError && e.code === 'NOT_DEPLOYED') {
                                setIsVoiceEdgeMissing(true);
                              }
                              setErrorBanner(e instanceof Error ? e.message : 'Unable to connect.');
                            });
                        }}
                        className="min-h-[34px] px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-bold cursor-pointer"
                      >
                        Retry Connection
                      </button>
                    </div>
                  </div>
                )}

                {errorBanner && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-rose-950/60 border border-rose-400/40 text-xs text-rose-100"
                  >
                    {errorBanner}
                  </div>
                )}
              </div>

              {/* Text Input Fallback Composer */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const val = textInput.trim();
                  if (!val) return;
                  setTextInput('');
                  void submitAdminCommand(val);
                }}
                className="shrink-0 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-white/10 bg-black/50 flex items-center gap-2"
              >
                <input
                  ref={textInputRef}
                  type="text"
                  value={textInput}
                  onChange={(e) => {
                    if (assistantState === 'speaking') {
                      interruptSpeech();
                    }
                    setTextInput(e.target.value);
                  }}
                  maxLength={2000}
                  placeholder="Type a command or ask ONEWALL AI..."
                  aria-label="Text input fallback for Admin AI"
                  className="flex-1 min-w-0 min-h-[42px] px-3.5 py-2 rounded-xl bg-white/8 border border-white/12 focus:border-emerald-400/60 focus:outline-none text-xs sm:text-sm text-white placeholder-zinc-400"
                />
                <button
                  type="submit"
                  disabled={!textInput.trim() || assistantState === 'thinking'}
                  aria-label="Send command"
                  className="w-10 h-10 rounded-xl bg-[#881337] hover:bg-[#9F1239] disabled:opacity-40 text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                </button>
              </form>
            </aside>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
