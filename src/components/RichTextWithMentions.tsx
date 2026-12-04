import { useMemo } from 'react';
import type { ResolvedMemberProfile } from './ProfileView';
import { UserBadges } from './RoleBadge';

export function findMentionQuery(
  text: string,
  cursorPos: number | null | undefined,
): { start: number; end: number; query: string } | null {
  const pos = typeof cursorPos === 'number' ? cursorPos : text.length;
  const before = text.slice(0, pos);
  const match = before.match(/(?:^|\s)@([a-zA-Z0-9._-]{0,28})$/);
  if (!match) return null;
  const query = match[1] ?? '';
  const atIndex = before.lastIndexOf('@');
  if (atIndex < 0) return null;
  return { start: atIndex, end: pos, query };
}

export function insertMentionToken(
  text: string,
  mentionRange: { start: number; end: number },
  username: string,
): { nextText: string; nextCursor: number } {
  const cleanHandle = username.trim().replace(/^@+/, '');
  const prefix = text.slice(0, mentionRange.start);
  const suffix = text.slice(mentionRange.end);
  const inserted = `@${cleanHandle} `;
  const nextText = `${prefix}${inserted}${suffix.startsWith(' ') ? suffix.slice(1) : suffix}`;
  return {
    nextText,
    nextCursor: prefix.length + inserted.length,
  };
}

interface MentionSuggestionsPopoverProps {
  query: string;
  membersMap?: Record<string, ResolvedMemberProfile>;
  excludeUserId?: string;
  darkSurface?: boolean;
  onSelect: (member: ResolvedMemberProfile, handle: string) => void;
}

export function MentionSuggestionsPopover({
  query,
  membersMap,
  excludeUserId,
  darkSurface = false,
  onSelect,
}: MentionSuggestionsPopoverProps) {
  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = Object.values(membersMap ?? {}).filter((m) => {
      if (!m.user_id || m.user_id === excludeUserId) return false;
      const handle = (
        m.username ||
        m.display_name.toLowerCase().replace(/[^a-z0-9._-]+/g, '')
      ).toLowerCase();
      if (!q) return true;
      return (
        handle.includes(q) ||
        m.username.toLowerCase().includes(q) ||
        m.display_name.toLowerCase().includes(q)
      );
    });
    list.sort((a, b) => {
      if (a.is_online !== b.is_online) return a.is_online ? -1 : 1;
      return a.display_name.localeCompare(b.display_name);
    });
    return list.slice(0, 6);
  }, [membersMap, excludeUserId, query]);

  if (suggestions.length === 0) return null;

  return (
    <div
      role="listbox"
      aria-label="Mention suggestions"
      className={`mt-1.5 rounded-xl overflow-hidden max-h-56 overflow-y-auto z-40 ${
        darkSurface
          ? 'bg-[#1A1426]/90 backdrop-blur-xl border border-white/12 shadow-xl text-zinc-100'
          : 'glass-modal text-[#1C1014] dark:text-zinc-100'
      }`}
    >
      <div
        className={`px-3 py-1 text-[10px] font-bold uppercase tracking-wider border-b ${
          darkSurface
            ? 'border-white/10 text-zinc-400'
            : 'border-black/[0.06] text-[#65676B] dark:border-white/[0.08] dark:text-zinc-400'
        }`}
      >
        Mention a member
      </div>
      {suggestions.map((member) => {
        const handle =
          member.username?.trim() ||
          member.display_name.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '') ||
          member.user_id.slice(0, 8);
        return (
          <button
            key={member.user_id}
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onSelect(member, handle);
            }}
            className={`w-full px-3 py-2 flex items-center gap-2.5 text-left transition-colors cursor-pointer ${
              darkSurface
                ? 'hover:bg-white/[0.08]'
                : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.08]'
            }`}
          >
            {member.avatar_url ? (
              <img
                src={member.avatar_url}
                alt={member.display_name}
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-full object-cover shrink-0 border border-black/10"
              />
            ) : (
              <span className="w-7 h-7 rounded-full bg-gradient-to-br from-[#580B1F] to-[#9F1239] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                {(member.display_name[0] || 'U').toUpperCase()}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1 min-w-0">
                <span className="text-xs font-semibold truncate">{member.display_name}</span>
                <UserBadges
                  isOwner={member.is_owner}
                  isDeveloper={Boolean(member.is_developer)}
                  isVerified={member.is_verified}
                  compact
                />
              </div>
              <span
                className={`text-[11px] font-mono truncate block ${
                  darkSurface ? 'text-zinc-400' : 'text-[#65676B] dark:text-zinc-400'
                }`}
              >
                @{handle}
              </span>
            </div>
            {member.is_online && (
              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" title="Online" />
            )}
          </button>
        );
      })}
    </div>
  );
}

interface RichTextWithMentionsProps {
  text: string;
  membersMap?: Record<string, ResolvedMemberProfile>;
  onOpenProfile?: (userId: string) => void;
  onHashtagClick?: (hashtag: string) => void;
  isOwnBubble?: boolean;
  darkSurface?: boolean;
  className?: string;
}

const SAFE_BARE_TLDS =
  '(?:com|org|net|edu|gov|io|gg|app|dev|online|tech|cloud|ai|xyz|info|biz|uk|ca|au|de|fr|jp|ph|sg|kr|tw|nz|eu|co\\.(?:uk|jp|kr|nz|in|id|za)|com\\.(?:ph|au|sg|my|tw|br))';

const PATH_REQUIRED_TLDS =
  '(?:co|me|tv|ly|to|us|in|be|fm|gl|cc|sh|so|lol|link|site|club|page|store|shop|space|live|pro|id|my)';

type RichTextToken =
  | { type: 'text'; value: string }
  | { type: 'link'; display: string; href: string; isEmail?: boolean }
  | { type: 'mention'; value: string }
  | { type: 'hashtag'; value: string };

function stripBalancedTrailingPunctuation(raw: string): {
  clean: string;
  trailing: string;
} {
  let clean = raw.replace(/[.,!?;:'"\]}]+$/g, '');
  while (clean.endsWith(')')) {
    const opens = (clean.match(/\(/g) || []).length;
    const closes = (clean.match(/\)/g) || []).length;
    if (closes > opens) {
      clean = clean.slice(0, -1).replace(/[.,!?;:'"\]}]+$/g, '');
    } else {
      break;
    }
  }
  return { clean, trailing: raw.slice(clean.length) };
}

function tokenizeRichText(text: string): RichTextToken[] {
  if (!text) return [];
  const pattern = new RegExp(
    [
      `https?:\\/\\/[^\\s<>"'\`\\]]+`,
      `www\\.[a-zA-Z0-9-]+(?:\\.[a-zA-Z0-9-]+)+(?:\\/[^\\s<>"'\`\\]]*)?`,
      `[a-zA-Z0-9._%+-]+@[a-zA-Z0-9-]+(?:\\.[a-zA-Z0-9-]+)+\\.[a-zA-Z]{2,}`,
      `[a-zA-Z0-9-]+(?:\\.[a-zA-Z0-9-]+)*\\.${SAFE_BARE_TLDS}(?:(?:\\/[^\\s<>"'\`\\]]*)|(?:\\?[^\\s<>"'\`\\]]*)|(?:#[^\\s<>"'\`\\]]*))?`,
      `[a-zA-Z0-9-]+(?:\\.[a-zA-Z0-9-]+)*\\.${PATH_REQUIRED_TLDS}(?:(?:\\/[^\\s<>"'\`\\]]+)|(?:\\?[^\\s<>"'\`\\]]+))`,
      `@[a-zA-Z0-9._-]{2,32}`,
      `#[a-zA-Z0-9_]{2,40}`,
    ].join('|'),
    'gi',
  );

  const tokens: RichTextToken[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    const raw = match[0];
    const start = match.index;
    const prevChar = start > 0 ? text[start - 1] : '';

    // Prevent false positives inside words/paths/handles
    if (/^www\./i.test(raw) || (!/^https?:\/\//i.test(raw) && !raw.includes('@') && !raw.startsWith('#'))) {
      // Bare domain or www. link: ensure clean left boundary
      if (prevChar && !/[\s(\[{"',:;!?]/.test(prevChar)) {
        continue;
      }
      // If bare domain without path/query, also ensure right boundary isn't mid-word
      const afterChar = text[start + raw.length] || '';
      if (afterChar && !/[\s).,!?;:'"\]}]/.test(afterChar)) {
        continue;
      }
    } else if (raw.startsWith('@')) {
      if (prevChar && /[a-zA-Z0-9._%+-]/.test(prevChar)) {
        continue;
      }
    } else if (raw.startsWith('#')) {
      if (prevChar && !/[\s(\[{"']/.test(prevChar)) {
        continue;
      }
    }

    if (start > lastIndex) {
      tokens.push({ type: 'text', value: text.slice(lastIndex, start) });
    }

    if (/^https?:\/\//i.test(raw) || /^www\./i.test(raw)) {
      const { clean, trailing } = stripBalancedTrailingPunctuation(raw);
      const href = /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
      tokens.push({ type: 'link', display: clean, href });
      if (trailing) {
        tokens.push({ type: 'text', value: trailing });
      }
    } else if (!raw.startsWith('@') && !raw.startsWith('#') && raw.includes('@')) {
      const { clean, trailing } = stripBalancedTrailingPunctuation(raw);
      tokens.push({
        type: 'link',
        display: clean,
        href: `mailto:${clean}`,
        isEmail: true,
      });
      if (trailing) {
        tokens.push({ type: 'text', value: trailing });
      }
    } else if (raw.startsWith('@')) {
      tokens.push({ type: 'mention', value: raw });
    } else if (raw.startsWith('#')) {
      tokens.push({ type: 'hashtag', value: raw });
    } else {
      // Bare domain link (e.g. discord.gg/ftY4z8RsHq, onewall.online)
      const { clean, trailing } = stripBalancedTrailingPunctuation(raw);
      tokens.push({
        type: 'link',
        display: clean,
        href: `https://${clean}`,
      });
      if (trailing) {
        tokens.push({ type: 'text', value: trailing });
      }
    }

    lastIndex = start + raw.length;
  }

  if (lastIndex < text.length) {
    tokens.push({ type: 'text', value: text.slice(lastIndex) });
  }

  return tokens;
}

export function RichTextWithMentions({
  text,
  membersMap,
  onOpenProfile,
  onHashtagClick,
  isOwnBubble = false,
  darkSurface = false,
  className = '',
}: RichTextWithMentionsProps) {
  const tokens = useMemo(() => tokenizeRichText(text), [text]);

  const resolveMemberByHandle = (handle: string): ResolvedMemberProfile | null => {
    const clean = handle.replace(/^@/, '').toLowerCase();
    for (const member of Object.values(membersMap ?? {})) {
      if (member.username && member.username.toLowerCase() === clean) {
        return member;
      }
      const slug = member.display_name.toLowerCase().replace(/[^a-z0-9._-]+/g, '');
      if (slug && slug === clean) {
        return member;
      }
    }
    return null;
  };

  return (
    <span className={`whitespace-pre-wrap break-words ${className}`}>
      {tokens.map((token, idx) => {
        if (token.type === 'link') {
          return (
            <a
              key={idx}
              href={token.href}
              target={token.isEmail ? undefined : '_blank'}
              rel={token.isEmail ? undefined : 'noopener noreferrer'}
              onClick={(e) => e.stopPropagation()}
              className={
                isOwnBubble
                  ? 'underline decoration-white/75 text-white hover:text-white/90 font-medium [overflow-wrap:anywhere] cursor-pointer'
                  : darkSurface
                    ? 'underline decoration-rose-300/60 text-rose-300 hover:opacity-85 font-medium [overflow-wrap:anywhere] cursor-pointer'
                    : 'underline decoration-current/60 text-[#881337] dark:text-rose-300 hover:opacity-80 font-medium [overflow-wrap:anywhere] cursor-pointer'
              }
            >
              {token.display}
            </a>
          );
        }
        if (token.type === 'mention') {
          const matched = resolveMemberByHandle(token.value);
          if (matched && onOpenProfile) {
            return (
              <button
                key={idx}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenProfile(matched.user_id);
                }}
                className={
                  isOwnBubble
                    ? 'font-semibold underline decoration-white/50 text-white hover:opacity-90 cursor-pointer'
                    : darkSurface
                      ? 'font-semibold text-sky-300 hover:underline cursor-pointer'
                      : 'font-semibold text-[#1877F2] dark:text-sky-400 hover:underline cursor-pointer'
                }
              >
                {token.value}
              </button>
            );
          }
          return (
            <span
              key={idx}
              className={
                isOwnBubble
                  ? 'font-semibold text-white'
                  : darkSurface
                    ? 'font-semibold text-sky-300'
                    : 'font-semibold text-[#1877F2] dark:text-sky-400'
              }
            >
              {token.value}
            </span>
          );
        }
        if (token.type === 'hashtag') {
          return onHashtagClick ? (
            <button
              key={idx}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onHashtagClick(token.value);
              }}
              className={
                isOwnBubble
                  ? 'font-semibold text-amber-200 hover:underline cursor-pointer'
                  : darkSurface
                    ? 'font-semibold text-rose-300 hover:underline cursor-pointer'
                    : 'font-semibold text-[#881337] dark:text-rose-300 hover:underline cursor-pointer'
              }
            >
              {token.value}
            </button>
          ) : (
            <span
              key={idx}
              className={
                isOwnBubble
                  ? 'font-semibold text-amber-200'
                  : darkSurface
                    ? 'font-semibold text-rose-300'
                    : 'font-semibold text-[#881337] dark:text-rose-300'
              }
            >
              {token.value}
            </span>
          );
        }
        return <span key={idx}>{token.value}</span>;
      })}
    </span>
  );
}
