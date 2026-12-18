import {
  Download,
  File as FileIcon,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Film,
  Mic,
  Pause,
  Play,
  Presentation,
  Send,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { formatVoiceDuration } from '../hooks/useVoiceRecorder';
import { getDocumentMeta, getFileExtension } from '../services/feedService';
import type { FeedMediaItem, FeedMediaType } from '../types/feed';

const VOICE_PLAY_EVENT = 'onewall-voice-message-play';

const STATIC_WAVE_PATTERN = [
  0.34, 0.56, 0.82, 0.44, 0.92, 0.68, 0.4, 0.75, 0.96, 0.52, 0.64, 0.86, 0.45,
  0.72, 0.9, 0.54, 0.78, 0.42, 0.66, 0.84, 0.48, 0.6, 0.38, 0.5,
];

export function formatAttachmentSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function AttachmentKindIcon({ name, ext }: { name: string; ext?: string }) {
  const lowerExt = (ext || getFileExtension(name)).toLowerCase();
  if (lowerExt === 'zip' || lowerExt === 'rar' || lowerExt === '7z') {
    return <FileArchive className="w-4 h-4 shrink-0" aria-hidden="true" />;
  }
  const meta = getDocumentMeta(name, ext);
  if (meta.kind === 'excel') {
    return <FileSpreadsheet className="w-4 h-4 shrink-0" aria-hidden="true" />;
  }
  if (meta.kind === 'ppt') {
    return <Presentation className="w-4 h-4 shrink-0" aria-hidden="true" />;
  }
  if (meta.kind === 'pdf' || meta.kind === 'word' || lowerExt === 'txt' || lowerExt === 'md') {
    return <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />;
  }
  return <FileIcon className="w-4 h-4 shrink-0" aria-hidden="true" />;
}

interface VoiceMessagePlayerProps {
  url: string;
  name?: string;
  durationSec?: number;
  isOwn?: boolean;
  compact?: boolean;
}

export function VoiceMessagePlayer({
  url,
  name = 'Voice message',
  durationSec,
  isOwn = false,
  compact = false,
}: VoiceMessagePlayerProps) {
  const playerId = useId();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [resolvedDuration, setResolvedDuration] = useState<number>(
    durationSec && durationSec > 0 ? durationSec : 0,
  );
  const [playbackRate, setPlaybackRate] = useState<1 | 1.5 | 2>(1);

  useEffect(() => {
    if (durationSec && durationSec > 0) {
      setResolvedDuration((prev) => (prev > 0 ? prev : durationSec));
    }
  }, [durationSec]);

  useEffect(() => {
    const onOtherPlay = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail !== playerId && audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
        setIsPlaying(false);
      }
    };
    window.addEventListener(VOICE_PLAY_EVENT, onOtherPlay);
    return () => window.removeEventListener(VOICE_PLAY_EVENT, onOtherPlay);
  }, [playerId]);

  const effectiveDuration =
    resolvedDuration > 0 && Number.isFinite(resolvedDuration)
      ? resolvedDuration
      : durationSec && durationSec > 0
        ? durationSec
        : 0;

  const progress =
    effectiveDuration > 0
      ? Math.min(1, Math.max(0, currentTime / effectiveDuration))
      : 0;

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      window.dispatchEvent(new CustomEvent(VOICE_PLAY_EVENT, { detail: playerId }));
      audio.playbackRate = playbackRate;
      void audio.play().catch(() => {
        setIsPlaying(false);
      });
    } else {
      audio.pause();
    }
  };

  const cycleRate = () => {
    const nextRate: 1 | 1.5 | 2 =
      playbackRate === 1 ? 1.5 : playbackRate === 1.5 ? 2 : 1;
    setPlaybackRate(nextRate);
    if (audioRef.current) {
      audioRef.current.playbackRate = nextRate;
    }
  };

  const handleSeek = (ratio: number) => {
    const audio = audioRef.current;
    if (!audio || effectiveDuration <= 0) return;
    const clampedRatio = Math.max(0, Math.min(1, ratio));
    audio.currentTime = clampedRatio * effectiveDuration;
    setCurrentTime(audio.currentTime);
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`flex items-center gap-2.5 ${
        compact ? 'min-w-[205px] max-w-[260px]' : 'min-w-[228px] sm:min-w-[258px] max-w-full'
      } rounded-2xl px-2.5 py-2 ${
        isOwn
          ? 'bg-white/15 border border-white/20 text-white'
          : 'bg-black/[0.045] dark:bg-white/[0.07] border border-black/[0.07] dark:border-white/[0.1] text-[#1C1014] dark:text-zinc-100'
      }`}
    >
      <audio
        ref={audioRef}
        src={url}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setResolvedDuration(d);
          }
        }}
        onDurationChange={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setResolvedDuration(d);
          }
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime);
        }}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
        }}
      />

      <button
        type="button"
        onClick={togglePlay}
        aria-label={isPlaying ? 'Pause voice message' : 'Play voice message'}
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-95 cursor-pointer ${
          isOwn
            ? 'bg-white text-[#881337] hover:bg-white/90'
            : 'bg-[#881337] text-white hover:bg-[#6B0F2B]'
        }`}
      >
        {isPlaying ? (
          <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
        ) : (
          <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
        )}
      </button>

      <div className="flex-1 min-w-0 space-y-1">
        <div
          role="slider"
          aria-label="Voice message progress"
          aria-valuemin={0}
          aria-valuemax={Math.round(effectiveDuration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            if (rect.width > 0) {
              handleSeek((e.clientX - rect.left) / rect.width);
            }
          }}
          className="flex items-center gap-[2.5px] h-6 cursor-pointer select-none"
        >
          {STATIC_WAVE_PATTERN.map((amp, i) => {
            const barRatio = (i + 1) / STATIC_WAVE_PATTERN.length;
            const active = barRatio <= progress;
            return (
              <span
                key={i}
                style={{ height: `${Math.round(amp * 20) + 4}px` }}
                className={`flex-1 min-w-[2.5px] rounded-full transition-colors ${
                  active
                    ? isOwn
                      ? 'bg-white'
                      : 'bg-[#881337] dark:bg-rose-400'
                    : isOwn
                      ? 'bg-white/35'
                      : 'bg-[#881337]/25 dark:bg-white/25'
                }`}
              />
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 text-[10.5px] font-medium tabular-nums">
          <span className={isOwn ? 'text-white/90' : 'text-[#5C434B] dark:text-zinc-400'}>
            {isPlaying || currentTime > 0
              ? `${formatVoiceDuration(currentTime)} / ${formatVoiceDuration(effectiveDuration)}`
              : formatVoiceDuration(effectiveDuration)}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={cycleRate}
              title="Playback speed"
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold cursor-pointer transition-colors ${
                isOwn
                  ? 'bg-white/20 hover:bg-white/30 text-white'
                  : 'bg-black/[0.06] hover:bg-black/[0.1] dark:bg-white/10 dark:hover:bg-white/20 text-[#5C434B] dark:text-zinc-300'
              }`}
            >
              {playbackRate}x
            </button>
            {!compact && (
              <a
                href={url}
                download={name}
                target="_blank"
                rel="noopener noreferrer"
                title="Download voice message"
                aria-label="Download voice message"
                className={`p-0.5 rounded transition-opacity hover:opacity-80 ${
                  isOwn ? 'text-white/85' : 'text-[#5C434B] dark:text-zinc-400'
                }`}
              >
                <Download className="w-3 h-3" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

interface ChatFileAttachmentCardProps {
  item: FeedMediaItem;
  isOwn?: boolean;
}

export function ChatFileAttachmentCard({
  item,
  isOwn = false,
}: ChatFileAttachmentCardProps) {
  const meta = useMemo(() => getDocumentMeta(item.name, item.ext), [item.name, item.ext]);
  const sizeLabel = formatAttachmentSize(item.sizeBytes);

  return (
    <a
      href={item.url}
      download={item.name || 'attachment'}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      className={`flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl border transition-colors min-w-[210px] max-w-full ${
        isOwn
          ? 'bg-white/15 hover:bg-white/20 border-white/20 text-white'
          : 'bg-black/[0.035] hover:bg-black/[0.06] dark:bg-white/[0.06] dark:hover:bg-white/[0.1] border-black/[0.08] dark:border-white/[0.1] text-[#1C1014] dark:text-zinc-100'
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
            isOwn
              ? 'bg-white/20 border-white/25 text-white'
              : `${meta.badgeBg} ${meta.badgeText}`
          }`}
        >
          <AttachmentKindIcon name={item.name} ext={item.ext} />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-semibold truncate" title={item.name}>
            {item.name || 'Attachment'}
          </p>
          <p
            className={`text-[10.5px] font-medium ${
              isOwn ? 'text-white/80' : 'text-[#5C434B] dark:text-zinc-400'
            }`}
          >
            {meta.label}
            {sizeLabel ? ` · ${sizeLabel}` : ''}
          </p>
        </div>
      </div>

      <span
        className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
          isOwn
            ? 'bg-white/20 text-white'
            : 'bg-[#881337]/10 dark:bg-rose-950/50 text-[#881337] dark:text-rose-300'
        }`}
        aria-hidden="true"
      >
        <Download className="w-3.5 h-3.5" />
      </span>
    </a>
  );
}

interface VoiceRecordingComposerBarProps {
  elapsedSec: number;
  waveformLevels: number[];
  isSending: boolean;
  onCancel: () => void;
  onStopPreview: () => void;
  onStopAndSend: () => void;
}

export function VoiceRecordingComposerBar({
  elapsedSec,
  waveformLevels,
  isSending,
  onCancel,
  onStopPreview,
  onStopAndSend,
}: VoiceRecordingComposerBarProps) {
  return (
    <div className="flex items-center gap-2 px-2 py-1 rounded-2xl bg-red-50/90 dark:bg-red-950/35 border border-red-200/80 dark:border-red-900/60">
      <button
        type="button"
        onClick={onCancel}
        disabled={isSending}
        title="Discard voice message"
        aria-label="Discard voice message"
        className="w-10 h-10 rounded-full flex items-center justify-center text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-950/70 shrink-0 cursor-pointer"
      >
        <Trash2 className="w-4 h-4" aria-hidden="true" />
      </button>

      <div className="flex items-center gap-2 flex-1 min-w-0">
        <span className="inline-flex items-center gap-1.5 shrink-0">
          <span className="w-2.5 h-2.5 rounded-full bg-red-600 animate-pulse" />
          <Mic className="w-3.5 h-3.5 text-red-700 dark:text-red-300 hidden sm:block" aria-hidden="true" />
        </span>

        <div className="flex-1 min-w-0 flex items-center gap-[2px] h-7 overflow-hidden">
          {waveformLevels.map((lvl, idx) => (
            <span
              key={idx}
              style={{ height: `${Math.round(lvl * 22) + 4}px` }}
              className="flex-1 min-w-[2.5px] rounded-full bg-red-600/80 dark:bg-rose-400/85 transition-[height] duration-75"
            />
          ))}
        </div>

        <span className="text-xs font-bold text-red-700 dark:text-red-200 tabular-nums shrink-0 pr-1">
          {formatVoiceDuration(elapsedSec)}
        </span>
      </div>

      <button
        type="button"
        onClick={onStopPreview}
        disabled={isSending}
        title="Stop and preview"
        aria-label="Stop recording to preview"
        className="w-9 h-9 rounded-full flex items-center justify-center bg-white dark:bg-zinc-900 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/60 shrink-0 cursor-pointer"
      >
        <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
      </button>

      <button
        type="button"
        onClick={onStopAndSend}
        disabled={isSending}
        title="Send voice message"
        aria-label="Send voice message"
        className="w-10 h-10 rounded-full flex items-center justify-center bg-[#881337] hover:bg-[#6B0F2B] text-white shrink-0 cursor-pointer disabled:opacity-50"
      >
        <Send className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  );
}

export interface StagedComposerAttachment {
  file: File;
  previewUrl: string;
  mediaType: FeedMediaType;
  durationSec?: number;
}

interface StagedMediaPreviewChipProps {
  attachment: StagedComposerAttachment;
  onRemove: () => void;
}

export function StagedMediaPreviewChip({
  attachment,
  onRemove,
}: StagedMediaPreviewChipProps) {
  const sizeLabel = formatAttachmentSize(attachment.file.size);

  if (attachment.mediaType === 'audio') {
    return (
      <div className="inline-flex items-center gap-2 p-1.5 pr-2 glass-subtle rounded-2xl max-w-full">
        <VoiceMessagePlayer
          url={attachment.previewUrl}
          name={attachment.file.name}
          durationSec={attachment.durationSec}
          compact
        />
        <button
          type="button"
          onClick={onRemove}
          aria-label="Remove voice message"
          className="w-7 h-7 flex items-center justify-center rounded-full text-[#5C434B] dark:text-zinc-400 hover:text-red-600 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    );
  }

  if (attachment.mediaType === 'image') {
    return (
      <div className="inline-flex items-center gap-2.5 p-1.5 pr-2.5 glass-subtle rounded-xl max-w-full">
        <img
          src={attachment.previewUrl}
          alt={attachment.file.name || 'Photo attachment preview'}
          className="w-12 h-12 rounded-lg object-cover shrink-0"
        />
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[#1C1014] dark:text-zinc-100 truncate max-w-[180px]">
            {attachment.file.name || 'Photo ready'}
          </p>
          {sizeLabel && (
            <p className="text-[11px] font-mono text-[#5C434B] dark:text-zinc-400">
              {sizeLabel}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onRemove}
          aria-label="Remove attachment"
          className="w-7 h-7 flex items-center justify-center rounded-full text-[#5C434B] dark:text-zinc-400 hover:text-red-600 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    );
  }

  if (attachment.mediaType === 'video') {
    return (
      <div className="inline-flex items-center gap-2.5 p-1.5 pr-2.5 glass-subtle rounded-xl max-w-full">
        <div className="w-11 h-11 rounded-lg bg-[#881337]/12 dark:bg-rose-950/50 text-[#881337] dark:text-rose-300 flex items-center justify-center shrink-0">
          <Film className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[#1C1014] dark:text-zinc-100 truncate max-w-[190px]">
            {attachment.file.name || 'Video ready'}
          </p>
          {sizeLabel && (
            <p className="text-[11px] font-mono text-[#5C434B] dark:text-zinc-400">
              Video · {sizeLabel}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={onRemove}
          aria-label="Remove video"
          className="w-7 h-7 flex items-center justify-center rounded-full text-[#5C434B] dark:text-zinc-400 hover:text-red-600 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    );
  }

  const meta = getDocumentMeta(attachment.file.name);
  return (
    <div className="inline-flex items-center gap-2.5 p-1.5 pr-2.5 glass-subtle rounded-xl max-w-full">
      <span
        className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${meta.badgeBg} ${meta.badgeText}`}
      >
        <AttachmentKindIcon name={attachment.file.name} />
      </span>
      <div className="min-w-0">
        <p className="text-xs font-semibold text-[#1C1014] dark:text-zinc-100 truncate max-w-[200px]">
          {attachment.file.name}
        </p>
        <p className="text-[11px] font-mono text-[#5C434B] dark:text-zinc-400">
          {meta.label}
          {sizeLabel ? ` · ${sizeLabel}` : ''}
        </p>
      </div>
      <button
        type="button"
        onClick={onRemove}
        aria-label="Remove file"
        className="w-7 h-7 flex items-center justify-center rounded-full text-[#5C434B] dark:text-zinc-400 hover:text-red-600 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  );
}
