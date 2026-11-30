import { Plus, X } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import {
  EXTRA_REACTION_EMOJIS,
  MESSENGER_REACTION_EMOJIS,
  type MessageReactionsSummary,
} from '../services/messageReactionsService';

interface MessageReactionPickerProps {
  isOwn: boolean;
  viewerEmoji: string | null;
  openDownward?: boolean;
  onSelectEmoji: (emoji: string) => void;
  onClose: () => void;
}

export function MessageReactionPicker({
  isOwn,
  viewerEmoji,
  openDownward = false,
  onSelectEmoji,
  onClose,
}: MessageReactionPickerProps) {
  const [showMore, setShowMore] = useState(false);

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9, y: openDownward ? -4 : 4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.9, y: openDownward ? -4 : 4 }}
      transition={{ duration: 0.14 }}
      onClick={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      role="toolbar"
      aria-label="React to message"
      className={`absolute z-40 max-w-[calc(100vw-2rem)] ${
        openDownward ? 'top-full mt-1.5' : 'bottom-full mb-1.5'
      } ${isOwn ? 'right-0' : 'left-0'}`}
    >
      <div className="bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-700 rounded-2xl shadow-[0_10px_30px_rgba(28,16,20,0.2)] px-1.5 py-1 flex flex-col gap-1">
        <div className="flex items-center gap-0.5 sm:gap-1">
          {MESSENGER_REACTION_EMOJIS.map((emoji) => {
            const active = viewerEmoji === emoji;
            return (
              <button
                key={emoji}
                type="button"
                onClick={() => {
                  onSelectEmoji(emoji);
                  onClose();
                }}
                aria-label={`React with ${emoji}`}
                aria-pressed={active}
                className={`w-9 h-9 sm:w-9 sm:h-9 rounded-full text-lg sm:text-[19px] flex items-center justify-center transition-transform hover:scale-125 active:scale-95 cursor-pointer ${
                  active
                    ? 'bg-[#F7EFF2] dark:bg-rose-950/70 ring-1 ring-[#881337]/45 dark:ring-rose-400/50'
                    : 'hover:bg-[#F7EFF2] dark:hover:bg-zinc-800'
                }`}
              >
                <span className="leading-none">{emoji}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setShowMore((prev) => !prev)}
            aria-label={showMore ? 'Fewer reactions' : 'More reactions'}
            aria-expanded={showMore}
            className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
              showMore
                ? 'bg-[#881337] text-white'
                : 'bg-[#F7EFF2] dark:bg-zinc-800 text-[#5C434B] dark:text-zinc-300 hover:text-[#1C1014] dark:hover:text-white'
            }`}
          >
            <Plus
              className={`w-4 h-4 transition-transform ${showMore ? 'rotate-45' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>

        {showMore && (
          <div className="flex items-center gap-0.5 sm:gap-1 pt-1 border-t border-[#F3E8EB] dark:border-zinc-800">
            {EXTRA_REACTION_EMOJIS.map((emoji) => {
              const active = viewerEmoji === emoji;
              return (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    onSelectEmoji(emoji);
                    onClose();
                  }}
                  aria-label={`React with ${emoji}`}
                  aria-pressed={active}
                  className={`w-9 h-9 rounded-full text-lg flex items-center justify-center transition-transform hover:scale-125 active:scale-95 cursor-pointer ${
                    active
                      ? 'bg-[#F7EFF2] dark:bg-rose-950/70 ring-1 ring-[#881337]/45 dark:ring-rose-400/50'
                      : 'hover:bg-[#F7EFF2] dark:hover:bg-zinc-800'
                  }`}
                >
                  <span className="leading-none">{emoji}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </motion.div>
  );
}

interface MessageReactionPillsProps {
  summary: MessageReactionsSummary;
  currentUserId: string;
  isOwn: boolean;
  isInspecting: boolean;
  onToggleInspect: () => void;
  onToggleEmoji: (emoji: string) => void;
  onOpenPicker: () => void;
  onCloseInspect: () => void;
}

export function MessageReactionPills({
  summary,
  currentUserId,
  isOwn,
  isInspecting,
  onToggleInspect,
  onToggleEmoji,
  onOpenPicker,
  onCloseInspect,
}: MessageReactionPillsProps) {
  if (summary.totalCount === 0) return null;

  const topEmojis = summary.groups.slice(0, 3).map((g) => g.emoji);
  const tooltipText = summary.groups
    .map((g) => `${g.emoji} ${g.reactors.map((r) => r.userName).join(', ')}`)
    .join(' · ');

  return (
    <div
      className={`relative -mt-2 z-20 flex ${isOwn ? 'justify-end pr-1.5' : 'justify-start pl-1.5'}`}
      onClick={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={onToggleInspect}
        title={tooltipText}
        aria-label={`${summary.totalCount} reaction${summary.totalCount === 1 ? '' : 's'}. Tap to view or react.`}
        className={`inline-flex items-center gap-1 px-2 py-0.5 min-h-[22px] rounded-full text-[11px] font-semibold shadow-sm border transition-transform active:scale-95 cursor-pointer ${
          summary.viewerEmoji
            ? 'bg-[#FFF1F4] dark:bg-rose-950/90 border-[#E5B8C4] dark:border-rose-700 text-[#881337] dark:text-rose-200'
            : 'bg-white dark:bg-zinc-900 border-[#E7D5DA] dark:border-zinc-700 text-[#1C1014] dark:text-zinc-100'
        }`}
      >
        <span className="inline-flex items-center -space-x-0.5 leading-none text-[13px]">
          {topEmojis.map((emoji) => (
            <span key={emoji}>{emoji}</span>
          ))}
        </span>
        {summary.totalCount > 1 && (
          <span className="tabular-nums text-[11px] leading-none">{summary.totalCount}</span>
        )}
      </button>

      {isInspecting && (
        <div
          className={`absolute bottom-full mb-1.5 z-40 w-56 max-w-[calc(100vw-2.5rem)] bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-700 rounded-xl shadow-xl p-2.5 space-y-2 ${
            isOwn ? 'right-0' : 'left-0'
          }`}
        >
          <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#F3E8EB] dark:border-zinc-800">
            <span className="text-[11px] font-bold text-[#1C1014] dark:text-zinc-100">
              Reactions ({summary.totalCount})
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  onCloseInspect();
                  onOpenPicker();
                }}
                className="text-[11px] font-semibold text-[#881337] dark:text-rose-300 hover:underline cursor-pointer"
              >
                React
              </button>
              <button
                type="button"
                onClick={onCloseInspect}
                aria-label="Close reactions"
                className="p-0.5 text-[#5C434B] dark:text-zinc-400 hover:text-[#1C1014] dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="max-h-40 overflow-y-auto space-y-1.5">
            {summary.groups.map((group) => (
              <div key={group.emoji} className="space-y-0.5">
                {group.reactors.map((reactor) => {
                  const isSelf = reactor.userId === currentUserId;
                  return (
                    <button
                      key={`${group.emoji}-${reactor.userId}`}
                      type="button"
                      onClick={() => {
                        if (isSelf) {
                          onToggleEmoji(group.emoji);
                          onCloseInspect();
                        }
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-1.5 py-1 rounded-lg text-left text-xs ${
                        isSelf
                          ? 'hover:bg-[#F7EFF2] dark:hover:bg-zinc-800 cursor-pointer'
                          : 'cursor-default'
                      }`}
                    >
                      <span className="truncate text-[#1C1014] dark:text-zinc-100 font-medium">
                        {isSelf ? `${reactor.userName} (You · tap to remove)` : reactor.userName}
                      </span>
                      <span className="text-sm shrink-0">{group.emoji}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
