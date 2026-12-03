import { ArrowUpRight, FileText, Image as ImageIcon, Video } from 'lucide-react';
import type { FeedMediaItem, FeedPostRecord } from '../types/feed';
import { summarizeCallLogPreview } from './callLog';
import { AnonymousPixelAvatar, deriveAnonPixelSeed } from './pixelAvatar';

export interface SharedPostPayload {
  id: string;
  author: string;
  isAnonymous: boolean;
  avatar?: string;
  pixelSeed?: string;
  caption: string;
  thumbUrl?: string;
  mediaCount?: number;
  mediaKind?: 'image' | 'video' | 'document' | null;
  createdAt?: string;
}

export interface FeedRepostPayload {
  id: string;
  userId: string;
  author: string;
  avatar?: string;
  pixelSeed?: string;
  isAnonymous: boolean;
  isOwner?: boolean;
  isVerified?: boolean;
  caption: string;
  media?: FeedMediaItem[];
  createdAt?: string;
}

const PREFIX = '[ONEWALL_POST_SHARE:';
const REPOST_PREFIX = '[ONEWALL_FEED_REPOST:';

export function parseFeedRepostCaption(caption: string): {
  quote: string;
  repost: FeedRepostPayload | null;
} {
  if (!caption) return { quote: '', repost: null };
  const idx = caption.indexOf(REPOST_PREFIX);
  if (idx === -1) {
    return { quote: caption, repost: null };
  }
  const endIdx = caption.lastIndexOf(']');
  if (endIdx <= idx + REPOST_PREFIX.length) {
    return { quote: caption, repost: null };
  }
  const jsonText = caption.slice(idx + REPOST_PREFIX.length, endIdx);
  try {
    const parsed = JSON.parse(jsonText) as Partial<FeedRepostPayload>;
    if (!parsed || typeof parsed.id !== 'string' || !parsed.id) {
      return { quote: caption, repost: null };
    }
    const cleanMedia = Array.isArray(parsed.media)
      ? parsed.media.filter(
          (m): m is FeedMediaItem =>
            Boolean(m && typeof m.url === 'string' && m.url && (m.type === 'image' || m.type === 'video' || m.type === 'document')),
        )
      : [];
    return {
      quote: caption.slice(0, idx).trim(),
      repost: {
        id: parsed.id,
        userId: typeof parsed.userId === 'string' ? parsed.userId : '',
        author: typeof parsed.author === 'string' && parsed.author ? parsed.author : 'Member',
        avatar: typeof parsed.avatar === 'string' ? parsed.avatar : '',
        pixelSeed: typeof parsed.pixelSeed === 'string' ? parsed.pixelSeed : undefined,
        isAnonymous: Boolean(parsed.isAnonymous),
        isOwner: Boolean(parsed.isOwner),
        isVerified: Boolean(parsed.isVerified),
        caption: typeof parsed.caption === 'string' ? parsed.caption : '',
        media: cleanMedia,
        createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : undefined,
      },
    };
  } catch {
    return { quote: caption, repost: null };
  }
}

export function encodeFeedRepostCaption(quote: string, sourcePost: FeedPostRecord): string {
  const nested = parseFeedRepostCaption(sourcePost.caption);
  let payload: FeedRepostPayload;
  if (nested.repost) {
    payload = nested.repost;
  } else {
    const isAnon = Boolean(sourcePost.is_anonymous) || sourcePost.author_name === 'Anonymous';
    const author = isAnon
      ? sourcePost.author_name?.trim() || 'Anonymous'
      : sourcePost.author_name?.trim() || 'Member';
    const safeMedia: FeedMediaItem[] = sourcePost.media.slice(0, 10).map((m) => ({
      url: m.url,
      path: '',
      type: m.type,
      name: m.name,
      sizeBytes: m.sizeBytes,
      ext: m.ext,
    }));
    payload = {
      id: sourcePost.id,
      userId: isAnon ? '' : sourcePost.user_id,
      author: author.slice(0, 80),
      avatar: isAnon ? '' : (sourcePost.author_avatar || '').slice(0, 320),
      pixelSeed: isAnon ? deriveAnonPixelSeed(sourcePost.user_id || sourcePost.id) : undefined,
      isAnonymous: isAnon,
      isOwner: !isAnon && Boolean(sourcePost.author_is_owner),
      isVerified: !isAnon && Boolean(sourcePost.author_is_verified),
      caption: sourcePost.caption.trim().slice(0, 1400),
      media: safeMedia,
      createdAt: sourcePost.created_at,
    };
  }
  const cleanQuote = quote.trim();
  const marker = `${REPOST_PREFIX}${JSON.stringify(payload)}]`;
  return cleanQuote ? `${cleanQuote}\n\n${marker}` : marker;
}

export function encodeSharedPostPayload(post: FeedPostRecord): string {
  const { quote, repost } = parseFeedRepostCaption(post.caption);
  const targetMedia = repost?.media?.length ? repost.media : post.media;
  const isAnon = repost ? repost.isAnonymous : Boolean(post.is_anonymous) || post.author_name === 'Anonymous';
  const author = repost
    ? repost.author
    : isAnon
      ? post.author_name?.trim() || 'Anonymous'
      : post.author_name?.trim() || 'ONEWALL Member';
  const firstImage = targetMedia.find((m) => m.type === 'image');
  const firstVideo = targetMedia.find((m) => m.type === 'video');
  const firstDoc = targetMedia.find((m) => m.type === 'document');
  const payload: SharedPostPayload = {
    id: repost?.id || post.id,
    author: author.slice(0, 80),
    isAnonymous: isAnon,
    avatar: isAnon ? '' : ((repost?.avatar ?? post.author_avatar) || '').slice(0, 320),
    pixelSeed: isAnon
      ? repost?.pixelSeed || deriveAnonPixelSeed(post.user_id || post.id)
      : undefined,
    caption: (quote || repost?.caption || post.caption).trim().slice(0, 260),
    thumbUrl: firstImage?.url || '',
    mediaCount: targetMedia.length,
    mediaKind: firstImage ? 'image' : firstVideo ? 'video' : firstDoc ? 'document' : null,
    createdAt: repost?.createdAt || post.created_at,
  };
  return `${PREFIX}${JSON.stringify(payload)}]`;
}

export function parseSharedPostMessage(
  body: string,
): { sharedPost: SharedPostPayload | null; remainingText: string } {
  const trimmed = body.trim();
  if (!trimmed.startsWith(PREFIX)) {
    return { sharedPost: null, remainingText: body };
  }
  const endIdx = trimmed.lastIndexOf(']');
  if (endIdx <= PREFIX.length) {
    return { sharedPost: null, remainingText: body };
  }
  const jsonText = trimmed.slice(PREFIX.length, endIdx);
  try {
    const parsed = JSON.parse(jsonText) as Partial<SharedPostPayload>;
    if (!parsed || typeof parsed.id !== 'string' || !parsed.id) {
      return { sharedPost: null, remainingText: body };
    }
    return {
      sharedPost: {
        id: parsed.id,
        author: typeof parsed.author === 'string' && parsed.author ? parsed.author : 'Member',
        isAnonymous: Boolean(parsed.isAnonymous),
        avatar: typeof parsed.avatar === 'string' ? parsed.avatar : '',
        pixelSeed: typeof parsed.pixelSeed === 'string' ? parsed.pixelSeed : undefined,
        caption: typeof parsed.caption === 'string' ? parsed.caption : '',
        thumbUrl: typeof parsed.thumbUrl === 'string' ? parsed.thumbUrl : '',
        mediaCount: typeof parsed.mediaCount === 'number' ? parsed.mediaCount : 0,
        mediaKind:
          parsed.mediaKind === 'image' ||
          parsed.mediaKind === 'video' ||
          parsed.mediaKind === 'document'
            ? parsed.mediaKind
            : null,
        createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : undefined,
      },
      remainingText: trimmed.slice(endIdx + 1).trim(),
    };
  } catch {
    return { sharedPost: null, remainingText: body };
  }
}

export function summarizeSharedPostPreview(body: string): string {
  const callSummary = summarizeCallLogPreview(body);
  if (callSummary) {
    return callSummary;
  }
  const { sharedPost } = parseSharedPostMessage(body);
  if (sharedPost) {
    return `Shared ${sharedPost.isAnonymous ? 'an anonymous post' : `${sharedPost.author}'s post`}`;
  }
  const { quote, repost } = parseFeedRepostCaption(body);
  if (repost) {
    if (quote) return quote;
    return `Shared ${repost.isAnonymous ? 'an anonymous post' : `${repost.author}'s post`}`;
  }
  return body;
}

interface SharedPostCardProps {
  post: SharedPostPayload;
  onOpenPost?: (postId: string) => void;
  isOwnBubble?: boolean;
}

export function SharedPostCard({
  post,
  onOpenPost,
  isOwnBubble = false,
}: SharedPostCardProps) {
  const initials =
    post.author
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('') || 'O';

  return (
    <button
      type="button"
      onClick={() => onOpenPost?.(post.id)}
      className={`w-full max-w-[300px] sm:max-w-[320px] text-left rounded-2xl overflow-hidden border transition-all cursor-pointer group ${
        isOwnBubble
          ? 'glass-modal text-[#1C1014] dark:text-white border-white/40 hover:border-white/60'
          : 'glass-surface text-[#1C1014] dark:text-white hover:border-[#881337]/35'
      }`}
    >
      {/* Author header preserving original post identity */}
      <div className="px-3 py-2.5 flex items-center justify-between gap-2 border-b border-black/[0.06] dark:border-white/[0.08]">
        <div className="flex items-center gap-2 min-w-0">
          {post.isAnonymous ? (
            <AnonymousPixelAvatar
              seedId={post.pixelSeed || post.id}
              alt={post.author}
              className="w-7 h-7 rounded-full border border-[#F6DF8D]/35 bg-[#1A102B]"
            />
          ) : post.avatar ? (
            <img
              src={post.avatar}
              alt={post.author}
              referrerPolicy="no-referrer"
              className="w-7 h-7 rounded-full object-cover border border-[#DEC7CE] dark:border-zinc-700 shrink-0"
            />
          ) : (
            <span className="w-7 h-7 rounded-full bg-gradient-to-br from-[#580B1F] to-[#9F1239] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
              {initials}
            </span>
          )}
          <div className="min-w-0">
            <p className="text-xs font-bold truncate dark:text-white">{post.author}</p>
            <p className="text-[10px] text-[#65676B] dark:text-zinc-200 leading-none">
              ONEWALL Post
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#881337] dark:text-rose-300 shrink-0 group-hover:translate-x-0.5 transition-transform">
          <span>View</span>
          <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
        </span>
      </div>

      {/* Compact preview thumbnail instead of huge standalone image */}
      {post.thumbUrl && (
        <div className="relative h-36 w-full bg-zinc-950/5 dark:bg-zinc-950 overflow-hidden">
          <img
            src={post.thumbUrl}
            alt={post.caption || 'Shared post preview'}
            referrerPolicy="no-referrer"
            loading="lazy"
            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
          />
          {post.mediaCount && post.mediaCount > 1 && (
            <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-black/70 text-white text-[10px] font-semibold tabular-nums">
              +{post.mediaCount - 1} more
            </span>
          )}
        </div>
      )}

      {/* Caption & media summary */}
      <div className="px-3 py-2.5 space-y-1">
        {post.caption ? (
          <p className="text-xs sm:text-[13px] leading-snug line-clamp-3 text-[#1C1014] dark:text-zinc-100">
            {post.caption}
          </p>
        ) : (
          <p className="text-xs text-[#65676B] dark:text-zinc-200 italic">
            Tap to view post on ONEWALL Feed
          </p>
        )}

        {!post.thumbUrl && post.mediaKind && (
          <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#5C434B] dark:text-zinc-200 pt-0.5">
            {post.mediaKind === 'video' ? (
              <Video className="w-3.5 h-3.5 text-[#881337] dark:text-rose-300" aria-hidden="true" />
            ) : post.mediaKind === 'document' ? (
              <FileText className="w-3.5 h-3.5 text-[#881337] dark:text-rose-300" aria-hidden="true" />
            ) : (
              <ImageIcon className="w-3.5 h-3.5 text-[#881337] dark:text-rose-300" aria-hidden="true" />
            )}
            <span>
              {post.mediaCount && post.mediaCount > 1
                ? `${post.mediaCount} attachments`
                : `Includes ${post.mediaKind}`}
            </span>
          </div>
        )}
      </div>
    </button>
  );
}
