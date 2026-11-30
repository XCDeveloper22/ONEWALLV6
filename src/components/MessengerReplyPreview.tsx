import { CornerUpLeft, Image as ImageIcon, X } from 'lucide-react';

interface MessengerReplyThreadProps {
  isOwn: boolean;
  label: string;
  previewText: string;
  mediaThumbnailUrl?: string | null;
  onJumpToOriginal?: () => void;
}

export function MessengerReplyThread({
  isOwn,
  label,
  previewText,
  mediaThumbnailUrl,
  onJumpToOriginal,
}: MessengerReplyThreadProps) {
  return (
    <div
      className={`flex flex-col max-w-full mb-[-7px] ${
        isOwn ? 'items-end' : 'items-start'
      }`}
    >
      <div
        className={`flex items-center gap-1 text-[11.5px] leading-tight font-medium text-[#6F545D] dark:text-zinc-400 mb-1 px-1 ${
          isOwn ? 'justify-end' : 'justify-start'
        }`}
      >
        <CornerUpLeft className="w-3 h-3 shrink-0 opacity-80" aria-hidden="true" />
        <span className="truncate max-w-[230px] sm:max-w-[300px]">{label}</span>
      </div>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onJumpToOriginal?.();
        }}
        title="Jump to original message"
        className={`group/reply relative z-0 inline-flex items-center gap-2 max-w-[260px] sm:max-w-[340px] px-3 pt-2 pb-3 rounded-[18px] text-[12.5px] leading-snug text-left transition-all ${
          onJumpToOriginal ? 'cursor-pointer hover:opacity-100 active:scale-[0.99]' : 'cursor-default'
        } ${
          isOwn
            ? 'bg-[#EFE3E7]/90 dark:bg-zinc-800/85 text-[#47333A] dark:text-zinc-300 border border-[#E2CFD5]/70 dark:border-zinc-700/70'
            : 'bg-[#F0E6EA]/90 dark:bg-zinc-800/80 text-[#47333A] dark:text-zinc-300 border border-[#E2CFD5]/70 dark:border-zinc-700/70'
        } opacity-85`}
      >
        {mediaThumbnailUrl ? (
          <img
            src={mediaThumbnailUrl}
            alt="Replied attachment"
            referrerPolicy="no-referrer"
            className="w-7 h-7 rounded-lg object-cover shrink-0 border border-black/10 dark:border-white/10"
          />
        ) : previewText.toLowerCase() === 'photo attachment' ? (
          <span className="w-6 h-6 rounded-md bg-black/5 dark:bg-white/10 flex items-center justify-center shrink-0">
            <ImageIcon className="w-3.5 h-3.5 opacity-75" aria-hidden="true" />
          </span>
        ) : null}
        <span className="line-clamp-2 break-words">{previewText || 'Attachment'}</span>
      </button>
    </div>
  );
}

interface MessengerReplyComposerBarProps {
  authorLabel: string;
  previewText: string;
  mediaThumbnailUrl?: string | null;
  onCancel: () => void;
}

export function MessengerReplyComposerBar({
  authorLabel,
  previewText,
  mediaThumbnailUrl,
  onCancel,
}: MessengerReplyComposerBarProps) {
  return (
    <div className="flex items-center justify-between gap-2.5 px-3 py-2 bg-[#F7EFF2] dark:bg-zinc-800/90 border border-[#DEC7CE] dark:border-zinc-700 rounded-2xl">
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <span
          className="w-1 self-stretch min-h-[28px] rounded-full bg-[#881337] dark:bg-rose-400 shrink-0"
          aria-hidden="true"
        />
        {mediaThumbnailUrl && (
          <img
            src={mediaThumbnailUrl}
            alt=""
            referrerPolicy="no-referrer"
            className="w-9 h-9 rounded-lg object-cover shrink-0 border border-[#DEC7CE] dark:border-zinc-700"
          />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-[12.5px] font-bold text-[#1C1014] dark:text-zinc-100 truncate">
            Replying to {authorLabel}
          </p>
          <p className="text-[12px] text-[#5C434B] dark:text-zinc-400 truncate">
            {previewText || 'Photo attachment'}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onCancel}
        aria-label="Cancel reply"
        className="w-7 h-7 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[#5C434B] dark:text-zinc-400 hover:text-[#1C1014] dark:hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  );
}
