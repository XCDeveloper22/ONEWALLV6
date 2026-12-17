import { useMemo, useState } from 'react';
import type { ResolvedMemberProfile } from './ProfileView';
import { RichTextWithMentions } from './RichTextWithMentions';

interface ExpandableTextProps {
  text: string;
  maxChars?: number;
  maxLines?: number;
  className?: string;
  buttonClassName?: string;
  scrollOnExpand?: boolean;
  scrollMaxHeightClass?: string;
  membersMap?: Record<string, ResolvedMemberProfile>;
  onOpenProfile?: (userId: string) => void;
  onHashtagClick?: (hashtag: string) => void;
  isOwnBubble?: boolean;
  darkSurface?: boolean;
}

function buildCollapsedPreview(text: string, maxChars: number, maxLines: number): {
  isTruncated: boolean;
  preview: string;
} {
  if (!text) {
    return { isTruncated: false, preview: '' };
  }

  const lines = text.split('\n');
  let truncatedByLines = false;
  let candidate = text;

  if (lines.length > maxLines) {
    candidate = lines.slice(0, maxLines).join('\n');
    truncatedByLines = true;
  }

  let truncatedByChars = false;
  if (candidate.length > maxChars) {
    const rawSlice = candidate.slice(0, maxChars);
    const lastSpace = Math.max(rawSlice.lastIndexOf(' '), rawSlice.lastIndexOf('\n'));
    candidate = lastSpace > maxChars - 45 && lastSpace > 0 ? rawSlice.slice(0, lastSpace) : rawSlice;
    truncatedByChars = true;
  }

  const isTruncated = truncatedByLines || truncatedByChars;
  return {
    isTruncated,
    preview: isTruncated ? candidate.trimEnd() : text,
  };
}

export function ExpandableText({
  text,
  maxChars = 280,
  maxLines = 6,
  className = '',
  buttonClassName = '',
  scrollOnExpand = true,
  scrollMaxHeightClass = 'max-h-40',
  membersMap,
  onOpenProfile,
  onHashtagClick,
  isOwnBubble = false,
  darkSurface = false,
}: ExpandableTextProps) {
  const [expanded, setExpanded] = useState(false);

  const { isTruncated, preview } = useMemo(
    () => buildCollapsedPreview(text, maxChars, maxLines),
    [text, maxChars, maxLines],
  );

  if (!text) return null;

  const toggleBtnStyle =
    buttonClassName ||
    (darkSurface
      ? 'font-semibold text-zinc-300 hover:text-rose-300 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 rounded cursor-pointer'
      : 'font-semibold text-[#6B5058] dark:text-zinc-300 hover:text-[#881337] dark:hover:text-rose-300 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#881337] rounded cursor-pointer');

  const renderContent = (content: string) => (
    <RichTextWithMentions
      text={content}
      membersMap={membersMap}
      onOpenProfile={onOpenProfile}
      onHashtagClick={onHashtagClick}
      isOwnBubble={isOwnBubble}
      darkSurface={darkSurface}
    />
  );

  if (!isTruncated) {
    return <p className={`whitespace-pre-wrap break-words ${className}`}>{renderContent(text)}</p>;
  }

  if (expanded && scrollOnExpand) {
    return (
      <div className="space-y-1.5 min-w-0">
        <div
          className={`${scrollMaxHeightClass} overflow-y-auto overscroll-contain pr-2 message-scrollbar ${
            isOwnBubble
              ? 'message-scrollbar-own'
              : darkSurface
                ? 'rounded-xl bg-white/[0.04] border border-white/[0.08] px-2.5 py-2'
                : 'rounded-xl bg-black/[0.025] dark:bg-white/[0.03] border border-black/[0.06] dark:border-white/[0.08] px-2.5 py-2'
          }`}
        >
          <p className={`whitespace-pre-wrap break-words ${className}`}>{renderContent(text)}</p>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setExpanded(false);
          }}
          className={`text-xs ${toggleBtnStyle}`}
        >
          See less
        </button>
      </div>
    );
  }

  return (
    <p className={`whitespace-pre-wrap break-words ${className}`}>
      {expanded ? (
        <>
          {renderContent(text)}{' '}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setExpanded(false);
            }}
            className={toggleBtnStyle}
          >
            See less
          </button>
        </>
      ) : (
        <>
          {renderContent(preview)}
          {'... '}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setExpanded(true);
            }}
            className={toggleBtnStyle}
          >
            See more
          </button>
        </>
      )}
    </p>
  );
}
