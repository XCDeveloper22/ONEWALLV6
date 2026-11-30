import { Phone, PhoneCall, PhoneMissed, PhoneOff, Video } from 'lucide-react';

export type CallLogOutcome = 'ended' | 'missed' | 'declined' | 'no-answer';

export interface CallLogPayload {
  callId: string;
  withVideo: boolean;
  outcome: CallLogOutcome;
  durationSeconds: number;
  endedAt: string;
}

const CALL_LOG_PREFIX = '[ONEWALL_CALL_LOG:';

export function encodeCallLogPayload(payload: CallLogPayload): string {
  const safe: CallLogPayload = {
    callId: payload.callId.slice(0, 120),
    withVideo: Boolean(payload.withVideo),
    outcome: payload.outcome,
    durationSeconds: Math.max(0, Math.floor(payload.durationSeconds || 0)),
    endedAt: payload.endedAt || new Date().toISOString(),
  };
  return `${CALL_LOG_PREFIX}${JSON.stringify(safe)}]`;
}

export function parseCallLogMessage(body: string): CallLogPayload | null {
  const trimmed = body.trim();
  if (!trimmed.startsWith(CALL_LOG_PREFIX)) return null;
  const endIdx = trimmed.lastIndexOf(']');
  if (endIdx <= CALL_LOG_PREFIX.length) return null;

  try {
    const parsed = JSON.parse(trimmed.slice(CALL_LOG_PREFIX.length, endIdx)) as Partial<CallLogPayload>;
    if (!parsed || typeof parsed.callId !== 'string') return null;
    const outcome: CallLogOutcome =
      parsed.outcome === 'ended' ||
      parsed.outcome === 'missed' ||
      parsed.outcome === 'declined' ||
      parsed.outcome === 'no-answer'
        ? parsed.outcome
        : 'ended';
    return {
      callId: parsed.callId,
      withVideo: Boolean(parsed.withVideo),
      outcome,
      durationSeconds:
        typeof parsed.durationSeconds === 'number' && Number.isFinite(parsed.durationSeconds)
          ? Math.max(0, Math.floor(parsed.durationSeconds))
          : 0,
      endedAt: typeof parsed.endedAt === 'string' && parsed.endedAt ? parsed.endedAt : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function formatMessengerCallDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;

  if (hrs > 0) {
    return mins > 0 ? `${hrs} hr${hrs === 1 ? '' : 's'} ${mins} min${mins === 1 ? '' : 's'}` : `${hrs} hr${hrs === 1 ? '' : 's'}`;
  }
  if (mins > 0) {
    return secs > 0 ? `${mins} min${mins === 1 ? '' : 's'} ${secs} sec${secs === 1 ? '' : 's'}` : `${mins} min${mins === 1 ? '' : 's'}`;
  }
  return `${secs} sec${secs === 1 ? '' : 's'}`;
}

export function formatCompactCallDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function summarizeCallLogPreview(body: string): string | null {
  const log = parseCallLogMessage(body);
  if (!log) return null;

  const mediaLabel = log.withVideo ? 'Video call' : 'Audio call';
  if (log.outcome === 'ended') {
    return `${mediaLabel} ended · ${formatCompactCallDuration(log.durationSeconds)}`;
  }
  if (log.outcome === 'declined') {
    return `${mediaLabel} declined`;
  }
  return `Missed ${log.withVideo ? 'video' : 'audio'} call`;
}

function formatEndedAtClock(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

interface CallLogCardProps {
  log: CallLogPayload;
  isOwnBubble?: boolean;
  onCallBack?: (withVideo: boolean) => void;
}

export function CallLogCard({
  log,
  isOwnBubble = false,
  onCallBack,
}: CallLogCardProps) {
  const isMissed = log.outcome === 'missed' || log.outcome === 'no-answer' || log.outcome === 'declined';
  const endedClock = formatEndedAtClock(log.endedAt);

  const title =
    log.outcome === 'ended'
      ? log.withVideo
        ? 'Video call ended'
        : 'Audio call ended'
      : log.outcome === 'declined'
        ? log.withVideo
          ? 'Video call declined'
          : 'Audio call declined'
        : log.withVideo
          ? 'Missed video call'
          : 'Missed audio call';

  const subtitle =
    log.outcome === 'ended'
      ? `${formatMessengerCallDuration(log.durationSeconds)}${endedClock ? ` · ${endedClock}` : ''}`
      : `${endedClock ? `${endedClock} · ` : ''}Tap to call back`;

  return (
    <div className="min-w-[180px] max-w-full sm:max-w-[270px] py-1 space-y-2.5">
      <div className="flex items-center gap-2.5">
        <span
          className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
            isMissed
              ? isOwnBubble
                ? 'bg-rose-950/50 text-rose-200 border border-white/15'
                : 'bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300'
              : isOwnBubble
                ? 'bg-white/20 text-white'
                : 'bg-[#F7EFF2] dark:bg-zinc-900 text-[#881337] dark:text-rose-300 border border-[#E7D5DA] dark:border-zinc-700'
          }`}
        >
          {isMissed ? (
            log.outcome === 'declined' ? (
              <PhoneOff className="w-4 h-4" aria-hidden="true" />
            ) : (
              <PhoneMissed className="w-4 h-4" aria-hidden="true" />
            )
          ) : log.withVideo ? (
            <Video className="w-4 h-4" aria-hidden="true" />
          ) : (
            <Phone className="w-4 h-4" aria-hidden="true" />
          )}
        </span>

        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold leading-tight truncate">{title}</p>
          <p
            className={`text-[11px] leading-tight mt-0.5 tabular-nums ${
              isOwnBubble
                ? 'text-white/80'
                : isMissed
                  ? 'text-rose-700 dark:text-rose-300 font-medium'
                  : 'text-[#5C434B] dark:text-zinc-400'
            }`}
          >
            {subtitle}
          </p>
        </div>
      </div>

      {onCallBack && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onCallBack(log.withVideo);
          }}
          className={`w-full min-h-[34px] px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
            isOwnBubble
              ? 'bg-white/20 hover:bg-white/30 text-white'
              : 'bg-white dark:bg-zinc-900 hover:bg-[#FCF9FA] dark:hover:bg-zinc-800 text-[#1C1014] dark:text-zinc-100 border border-[#E7D5DA] dark:border-zinc-700'
          }`}
        >
          {log.withVideo ? (
            <Video className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <PhoneCall className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          <span>Call back</span>
        </button>
      )}
    </div>
  );
}
