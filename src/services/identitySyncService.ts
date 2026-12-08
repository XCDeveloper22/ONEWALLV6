import { sanitizeWebsiteAvatarUrl } from '../lib/identity';
import { parseFeedRepostCaption } from '../lib/sharedPost';
import { supabase } from '../supabaseClient';

const LOCAL_STORIES_KEY = 'onewall_user_stories_fallback_v1';
const LOCAL_STORY_VIEWS_KEY = 'onewall_story_views_fallback_v1';
const LOCAL_POLLS_KEY = 'onewall_local_polls_v1';
const LOCAL_CONFESSION_COMMENTS_KEY = 'onewall_local_confession_comments_v1';

function patchLocalArray<T extends Record<string, unknown>>(
  key: string,
  updater: (item: T) => T,
): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return;
    const updated = parsed.map((entry) =>
      entry && typeof entry === 'object' ? updater(entry as T) : entry,
    );
    window.localStorage.setItem(key, JSON.stringify(updated));
  } catch {
    // Ignore localStorage parse/quota errors
  }
}

async function runWithTimeout(tasks: PromiseLike<unknown>[], timeoutMs = 1500): Promise<void> {
  try {
    await Promise.race([
      Promise.allSettled(tasks),
      new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  } catch {
    // Best-effort sync; never block or throw on profile/nickname saves
  }
}

async function syncOwnPublicFeedRepostPayloads(
  userId: string,
  cleanName: string,
  cleanAvatar: string,
): Promise<void> {
  try {
    const { data, error } = await supabase
      .from('feed_posts')
      .select('id, caption')
      .eq('user_id', userId)
      .like('caption', '%[ONEWALL_FEED_REPOST:%')
      .limit(100);

    if (error || !data || data.length === 0) return;

    const updates = data
      .map((row) => {
        const id = String(row.id ?? '');
        const caption = String(row.caption ?? '');
        const { quote, repost } = parseFeedRepostCaption(caption);
        if (!id || !repost || repost.isAnonymous || repost.userId !== userId) {
          return null;
        }
        const nextPayload = {
          ...repost,
          author: cleanName,
          avatar: cleanAvatar.slice(0, 320),
        };
        const marker = `[ONEWALL_FEED_REPOST:${JSON.stringify(nextPayload)}]`;
        const nextCaption = quote ? `${quote}\n\n${marker}` : marker;
        if (nextCaption === caption) return null;
        return supabase
          .from('feed_posts')
          .update({ caption: nextCaption, updated_at: new Date().toISOString() })
          .eq('id', id)
          .eq('user_id', userId);
      })
      .filter((op): op is NonNullable<typeof op> => Boolean(op));

    if (updates.length > 0) {
      await Promise.allSettled(updates);
    }
  } catch {
    // Non-blocking
  }
}

/**
 * Propagates updated public display name and avatar URL to all past public
 * content owned by the user across Supabase tables and local caches.
 * Never modifies anonymous content (`is_anonymous = true`) or Confessions.
 */
export async function syncPublicProfileAcrossPastContent(input: {
  userId: string;
  displayName: string;
  avatarUrl: string;
}): Promise<void> {
  const userId = input.userId.trim();
  if (!userId) return;

  const cleanName = input.displayName.trim().slice(0, 80) || 'ONEWALL Member';
  const cleanAvatar = sanitizeWebsiteAvatarUrl(input.avatarUrl).slice(0, 2000);
  const now = new Date().toISOString();

  // Update local fallback caches immediately
  patchLocalArray<Record<string, unknown>>(LOCAL_STORIES_KEY, (s) =>
    s.user_id === userId ? { ...s, author_name: cleanName, author_avatar: cleanAvatar } : s,
  );
  patchLocalArray<Record<string, unknown>>(LOCAL_STORY_VIEWS_KEY, (v) =>
    v.viewer_id === userId ? { ...v, viewer_name: cleanName, viewer_avatar: cleanAvatar } : v,
  );
  patchLocalArray<Record<string, unknown>>(LOCAL_POLLS_KEY, (p) =>
    p.user_id === userId ? { ...p, creator_name: cleanName, creator_avatar: cleanAvatar } : p,
  );
  patchLocalArray<Record<string, unknown>>(LOCAL_CONFESSION_COMMENTS_KEY, (c) =>
    c.user_id === userId && !c.is_anonymous ? { ...c, author_label: cleanName } : c,
  );

  const tasks: PromiseLike<unknown>[] = [
    supabase
      .from('feed_posts')
      .update({ author_name: cleanName, author_avatar: cleanAvatar, updated_at: now })
      .eq('user_id', userId)
      .eq('is_anonymous', false),
    syncOwnPublicFeedRepostPayloads(userId, cleanName, cleanAvatar),
    supabase
      .from('feed_comments')
      .update({ author_name: cleanName, author_avatar: cleanAvatar })
      .eq('user_id', userId)
      .eq('is_anonymous', false),
    supabase
      .from('feed_reactions')
      .update({ user_name: cleanName, user_avatar: cleanAvatar })
      .eq('user_id', userId),
    supabase
      .from('user_stories')
      .update({ author_name: cleanName, author_avatar: cleanAvatar })
      .eq('user_id', userId),
    supabase
      .from('story_views')
      .update({ viewer_name: cleanName, viewer_avatar: cleanAvatar })
      .eq('viewer_id', userId),
    supabase
      .from('world_chat_messages')
      .update({ author_name: cleanName, author_avatar: cleanAvatar })
      .eq('user_id', userId)
      .eq('is_anonymous', false),
    supabase
      .from('suggestions')
      .update({ author_name: cleanName, updated_at: now })
      .eq('user_id', userId)
      .eq('is_anonymous', false),
    supabase
      .from('lost_found_items')
      .update({ author_name: cleanName, author_avatar: cleanAvatar, updated_at: now })
      .eq('user_id', userId),
    supabase
      .from('marketplace_items')
      .update({ seller_name: cleanName, seller_avatar: cleanAvatar, updated_at: now })
      .eq('user_id', userId),
    supabase
      .from('polls')
      .update({ creator_name: cleanName, creator_avatar: cleanAvatar, updated_at: now })
      .eq('user_id', userId),
    supabase
      .from('confession_comments')
      .update({ author_label: cleanName })
      .eq('user_id', userId)
      .eq('is_anonymous', false),
    supabase
      .from('direct_messages')
      .update({ sender_name: cleanName, sender_avatar: cleanAvatar })
      .eq('sender_id', userId),
    supabase
      .from('profile_wall_posts')
      .update({ author_name: cleanName, author_avatar: cleanAvatar })
      .eq('author_id', userId),
    supabase
      .from('study_groups')
      .update({ creator_name: cleanName, updated_at: now })
      .eq('creator_id', userId),
    supabase
      .from('study_group_members')
      .update({ member_name: cleanName, member_avatar: cleanAvatar })
      .eq('user_id', userId),
    supabase
      .from('group_posts')
      .update({ author_name: cleanName, author_avatar: cleanAvatar })
      .eq('user_id', userId),
    supabase
      .from('group_shared_materials')
      .update({ sharer_name: cleanName })
      .eq('user_id', userId),
    supabase
      .from('group_chat_messages')
      .update({ sender_name: cleanName, sender_avatar: cleanAvatar })
      .eq('user_id', userId),
    supabase
      .from('campus_events')
      .update({ creator_name: cleanName, creator_avatar: cleanAvatar, updated_at: now })
      .eq('creator_id', userId),
    supabase
      .from('event_rsvps')
      .update({ user_name: cleanName, user_avatar: cleanAvatar })
      .eq('user_id', userId),
    supabase
      .from('tutoring_listings')
      .update({ author_name: cleanName, author_avatar: cleanAvatar, updated_at: now })
      .eq('user_id', userId),
    supabase
      .from('tutoring_reviews')
      .update({ reviewer_name: cleanName })
      .eq('reviewer_id', userId),
    supabase
      .from('notes')
      .update({ author_name: cleanName })
      .eq('user_id', userId),
    supabase
      .from('user_notifications')
      .update({ actor_name: cleanName, actor_avatar: cleanAvatar })
      .eq('actor_id', userId)
      .eq('is_anonymous', false),
  ];

  await runWithTimeout(tasks, 1500);
}

/**
 * Propagates updated anonymous nickname to all past anonymous content
 * owned by the user (`is_anonymous = true`).
 * Never modifies public content or Confessions post titles (`Confession #N`).
 */
export async function syncAnonNicknameAcrossPastContent(input: {
  userId: string;
  anonNickname: string;
}): Promise<void> {
  const userId = input.userId.trim();
  const cleanNick = input.anonNickname.trim().slice(0, 40);
  if (!userId || !cleanNick) return;

  const now = new Date().toISOString();

  patchLocalArray<Record<string, unknown>>(LOCAL_CONFESSION_COMMENTS_KEY, (c) =>
    c.user_id === userId && Boolean(c.is_anonymous) ? { ...c, author_label: cleanNick } : c,
  );

  const tasks: PromiseLike<unknown>[] = [
    supabase
      .from('feed_posts')
      .update({ author_name: cleanNick, updated_at: now })
      .eq('user_id', userId)
      .eq('is_anonymous', true),
    supabase
      .from('feed_comments')
      .update({ author_name: cleanNick })
      .eq('user_id', userId)
      .eq('is_anonymous', true),
    supabase
      .from('world_chat_messages')
      .update({ author_name: cleanNick })
      .eq('user_id', userId)
      .eq('is_anonymous', true),
    supabase
      .from('suggestions')
      .update({ author_name: cleanNick, updated_at: now })
      .eq('user_id', userId)
      .eq('is_anonymous', true),
    supabase
      .from('confession_comments')
      .update({ author_label: cleanNick })
      .eq('user_id', userId)
      .eq('is_anonymous', true),
    supabase
      .from('user_notifications')
      .update({ actor_name: cleanNick })
      .eq('actor_id', userId)
      .eq('is_anonymous', true),
  ];

  await runWithTimeout(tasks, 1500);
}
