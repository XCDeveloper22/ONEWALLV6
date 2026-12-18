import { useCallback, useEffect, useRef, useState } from 'react';

export const MAX_VOICE_RECORDING_SECONDS = 300; // 5 minutes
const WAVEFORM_BAR_COUNT = 22;

export interface RecordedVoiceNote {
  file: File;
  previewUrl: string;
  durationSec: number;
}

export type VoiceRecorderStatus = 'idle' | 'recording' | 'recorded';

export function formatVoiceDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return '0:00';
  const clamped = Math.floor(totalSeconds);
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function pickSupportedAudioMimeType(): { mimeType: string; ext: string } {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return { mimeType: '', ext: 'webm' };
  }
  const candidates: Array<{ mimeType: string; ext: string }> = [
    { mimeType: 'audio/webm;codecs=opus', ext: 'webm' },
    { mimeType: 'audio/webm', ext: 'webm' },
    { mimeType: 'audio/mp4;codecs=mp4a.40.2', ext: 'm4a' },
    { mimeType: 'audio/mp4', ext: 'm4a' },
    { mimeType: 'audio/ogg;codecs=opus', ext: 'ogg' },
    { mimeType: 'audio/ogg', ext: 'ogg' },
  ];
  for (const candidate of candidates) {
    if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
      return candidate;
    }
  }
  return { mimeType: '', ext: 'webm' };
}

export function useVoiceRecorder() {
  const [status, setStatus] = useState<VoiceRecorderStatus>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [waveformLevels, setWaveformLevels] = useState<number[]>(() =>
    Array.from({ length: WAVEFORM_BAR_COUNT }, () => 0.16),
  );
  const [recordedVoice, setRecordedVoice] = useState<RecordedVoiceNote | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const meterTimerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);
  const discardOnStopRef = useRef(false);
  const stopPromiseResolveRef = useRef<((note: RecordedVoiceNote | null) => void) | null>(null);
  const chosenFormatRef = useRef<{ mimeType: string; ext: string }>({
    mimeType: 'audio/webm',
    ext: 'webm',
  });

  const isSupported =
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined';

  const cleanupHardware = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (meterTimerRef.current) {
      window.clearInterval(meterTimerRef.current);
      meterTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    mediaRecorderRef.current = null;
  }, []);

  const clearRecorded = useCallback(() => {
    setRecordedVoice((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
    setElapsedSec(0);
    setStatus('idle');
    setError(null);
  }, []);

  const cancelRecording = useCallback(() => {
    discardOnStopRef.current = true;
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    cleanupHardware();
    chunksRef.current = [];
    if (stopPromiseResolveRef.current) {
      stopPromiseResolveRef.current(null);
      stopPromiseResolveRef.current = null;
    }
    setRecordedVoice((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
    setElapsedSec(0);
    setWaveformLevels(Array.from({ length: WAVEFORM_BAR_COUNT }, () => 0.16));
    setStatus('idle');
    setError(null);
  }, [cleanupHardware]);

  const stopRecording = useCallback((): Promise<RecordedVoiceNote | null> => {
    const recorder = mediaRecorderRef.current;
    if (!recorder || recorder.state === 'inactive') {
      return Promise.resolve(recordedVoice);
    }
    discardOnStopRef.current = false;
    return new Promise((resolve) => {
      stopPromiseResolveRef.current = resolve;
      try {
        recorder.stop();
      } catch {
        cleanupHardware();
        setStatus('idle');
        stopPromiseResolveRef.current = null;
        resolve(null);
      }
    });
  }, [cleanupHardware, recordedVoice]);

  const startRecording = useCallback(async () => {
    if (!isSupported) {
      setError('Voice recording is not supported in this browser.');
      return;
    }
    if (status === 'recording') return;

    setError(null);
    setRecordedVoice((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;

      const format = pickSupportedAudioMimeType();
      chosenFormatRef.current = format;
      const recorder = format.mimeType
        ? new MediaRecorder(stream, { mimeType: format.mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      discardOnStopRef.current = false;
      mediaRecorderRef.current = recorder;
      startedAtRef.current = Date.now();
      setElapsedSec(0);
      setStatus('recording');

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const shouldDiscard = discardOnStopRef.current;
        const duration = Math.max(
          1,
          Math.round((Date.now() - startedAtRef.current) / 1000),
        );
        const rawMime =
          recorder.mimeType || chosenFormatRef.current.mimeType || 'audio/webm';
        const cleanMime = rawMime.split(';')[0]?.trim() || 'audio/webm';
        const ext = cleanMime.includes('mp4')
          ? 'm4a'
          : cleanMime.includes('ogg')
            ? 'ogg'
            : chosenFormatRef.current.ext || 'webm';

        const chunks = chunksRef.current.slice();
        chunksRef.current = [];
        cleanupHardware();

        if (shouldDiscard || chunks.length === 0) {
          setStatus('idle');
          if (stopPromiseResolveRef.current) {
            stopPromiseResolveRef.current(null);
            stopPromiseResolveRef.current = null;
          }
          return;
        }

        const blob = new Blob(chunks, { type: cleanMime });
        if (blob.size === 0) {
          setError('No audio was captured. Try speaking closer to the microphone.');
          setStatus('idle');
          if (stopPromiseResolveRef.current) {
            stopPromiseResolveRef.current(null);
            stopPromiseResolveRef.current = null;
          }
          return;
        }

        const file = new File([blob], `voice-note-${Date.now()}.${ext}`, {
          type: cleanMime,
        });
        const previewUrl = URL.createObjectURL(blob);
        const note: RecordedVoiceNote = {
          file,
          previewUrl,
          durationSec: duration,
        };
        setRecordedVoice(note);
        setElapsedSec(duration);
        setStatus('recorded');
        if (stopPromiseResolveRef.current) {
          stopPromiseResolveRef.current(note);
          stopPromiseResolveRef.current = null;
        }
      };

      recorder.start(250);

      timerRef.current = window.setInterval(() => {
        const nextSec = Math.floor((Date.now() - startedAtRef.current) / 1000);
        setElapsedSec(nextSec);
        if (nextSec >= MAX_VOICE_RECORDING_SECONDS) {
          void stopRecording();
        }
      }, 250);

      // Live audio level meter (best-effort; falls back gracefully if blocked)
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 64;
          source.connect(analyser);
          const buffer = new Uint8Array(analyser.frequencyBinCount);
          meterTimerRef.current = window.setInterval(() => {
            analyser.getByteFrequencyData(buffer);
            let sum = 0;
            for (let i = 0; i < buffer.length; i++) sum += buffer[i];
            const avg = buffer.length > 0 ? sum / buffer.length / 255 : 0;
            const level = Math.max(0.14, Math.min(1, avg * 2.2));
            setWaveformLevels((prev) => [...prev.slice(1), level]);
          }, 85);
        }
      } catch {
        // Ignore AudioContext visualizer error
      }
    } catch (err) {
      cleanupHardware();
      setStatus('idle');
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setError('Microphone access was denied. Enable mic permissions to send voice mail.');
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setError('No microphone was found on this device.');
      } else {
        setError(err instanceof Error ? err.message : 'Could not start voice recording.');
      }
    }
  }, [cleanupHardware, isSupported, status, stopRecording]);

  useEffect(() => {
    return () => {
      discardOnStopRef.current = true;
      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // ignore
        }
      }
      cleanupHardware();
    };
  }, [cleanupHardware]);

  return {
    isSupported,
    status,
    elapsedSec,
    waveformLevels,
    recordedVoice,
    error,
    setError,
    startRecording,
    stopRecording,
    cancelRecording,
    clearRecorded,
  };
}
