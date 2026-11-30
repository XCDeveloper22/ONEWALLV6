import type { RealtimeChannel } from '@supabase/supabase-js';
import { isDeveloperEmail, isOwnerEmail, sanitizeWebsiteAvatarUrl } from '../lib/identity';
import { supabase } from '../supabaseClient';
import type { OnlineUserPresence, WorkspaceSection } from '../types/presence';
import type { BannerTone } from '../types/social';

const PRESENCE_CHANNEL_NAME = 'onewall-active-users';

interface RawPresenceMeta {
  user_id?: string;
  display_name?: string;
  email?: string;
  avatar_url?: string | null;
  cover_url?: string;
  banner_tone?: BannerTone;
  is_owner?: boolean;
  is_developer?: boolean;
  is_verified?: boolean;
  active_section?: WorkspaceSection;
  device?: 'Mobile' | 'Desktop';
  online_at?: string;
  last_seen_at?: string;
}

export interface PresenceController {
  updateIdentity: (
    displayName: string,
    avatarUrl: string | null,
    coverUrl?: string,
    bannerTone?: BannerTone,
  ) => void;
  updateActivity: (section: WorkspaceSection, device: 'Mobile' | 'Desktop') => void;
  updateVerification: (isVerified: boolean) => void;
  updateDeveloper: (isDeveloper: boolean) => void;
  refreshSync: () => void;
  cleanup: () => Promise<void>;
}

let activePresenceTeardown: Promise<void> | null = null;

async function forceRemoveStalePresenceChannels(): Promise<void> {
  const topic = `realtime:${PRESENCE_CHANNEL_NAME}`;
  const staleChannels = supabase.getChannels().filter((c) => c.topic === topic);
  for (const stale of staleChannels) {
    try {
      await stale.untrack();
    } catch {
      // Ignore untrack failures on teardown
    }
    try {
      await supabase.removeChannel(stale);
    } catch {
      // Ignore remove failures
    }
    try {
      if (supabase.getChannels().includes(stale)) {
        stale.teardown();
      }
    } catch {
      // Ignore teardown fallback failures
    }
  }
}

function normalizeSection(raw: unknown): WorkspaceSection {
  if (
    raw === 'chat' ||
    raw === 'messages' ||
    raw === 'online' ||
    raw === 'feed' ||
    raw === 'confessions' ||
    raw === 'polls' ||
    raw === 'saved' ||
    raw === 'marketplace' ||
    raw === 'suggestions' ||
    raw === 'lost-found' ||
    raw === 'live' ||
    raw === 'reviewer' ||
    raw === 'profile'
  ) {
    return raw;
  }
  return 'feed';
}

function extractUsersFromState(
  channel: RealtimeChannel,
  currentUserId: string,
): OnlineUserPresence[] {
  const state = channel.presenceState<RawPresenceMeta>();
  const byUserId = new Map<string, OnlineUserPresence>();

  for (const [key, entries] of Object.entries(state)) {
    if (!Array.isArray(entries) || entries.length === 0) continue;

    for (const entry of entries) {
      const uid = typeof entry.user_id === 'string' && entry.user_id ? entry.user_id : key;
      if (!uid) continue;

      const lastSeen =
        typeof entry.last_seen_at === 'string' && entry.last_seen_at
          ? entry.last_seen_at
          : new Date().toISOString();
      const onlineAt =
        typeof entry.online_at === 'string' && entry.online_at ? entry.online_at : lastSeen;

      const entryIsOwner = Boolean(entry.is_owner) || isOwnerEmail(entry.email);
      const entryIsDeveloper = Boolean(entry.is_developer) || isDeveloperEmail(entry.email);

      const existing = byUserId.get(uid);
      if (!existing) {
        byUserId.set(uid, {
          user_id: uid,
          display_name:
            typeof entry.display_name === 'string' && entry.display_name.trim()
              ? entry.display_name.trim()
              : 'ONEWALL Member',
          email: '',
          avatar_url:
            typeof entry.avatar_url === 'string'
              ? sanitizeWebsiteAvatarUrl(entry.avatar_url) || null
              : null,
          cover_url: typeof entry.cover_url === 'string' ? entry.cover_url.trim() : '',
          banner_tone:
            entry.banner_tone === 'rosewood' ||
            entry.banner_tone === 'obsidian' ||
            entry.banner_tone === 'crimson'
              ? entry.banner_tone
              : 'maroon',
          is_owner: entryIsOwner,
          is_developer: entryIsDeveloper,
          is_verified: Boolean(entry.is_verified),
          active_section: normalizeSection(entry.active_section),
          device: entry.device === 'Mobile' ? 'Mobile' : 'Desktop',
          online_at: onlineAt,
          last_seen_at: lastSeen,
          session_count: 1,
        });
      } else {
        existing.session_count += 1;
        existing.is_owner = existing.is_owner || entryIsOwner;
        existing.is_developer = Boolean(existing.is_developer) || entryIsDeveloper;
        existing.is_verified = existing.is_verified || Boolean(entry.is_verified);
        if (existing.is_owner) {
          existing.email = '';
        }
        if (new Date(lastSeen).getTime() >= new Date(existing.last_seen_at).getTime()) {
          existing.last_seen_at = lastSeen;
          existing.active_section = normalizeSection(entry.active_section);
          existing.device = entry.device === 'Mobile' ? 'Mobile' : 'Desktop';
          if (entry.display_name?.trim()) existing.display_name = entry.display_name.trim();
          if (typeof entry.avatar_url === 'string') {
            existing.avatar_url = sanitizeWebsiteAvatarUrl(entry.avatar_url) || null;
          }
          if (typeof entry.cover_url === 'string') {
            existing.cover_url = entry.cover_url.trim();
          }
          if (
            entry.banner_tone === 'maroon' ||
            entry.banner_tone === 'rosewood' ||
            entry.banner_tone === 'obsidian' ||
            entry.banner_tone === 'crimson'
          ) {
            existing.banner_tone = entry.banner_tone;
          }
        }
        if (new Date(onlineAt).getTime() < new Date(existing.online_at).getTime()) {
          existing.online_at = onlineAt;
        }
      }
    }
  }

  return Array.from(byUserId.values()).sort((a, b) => {
    if (a.user_id === currentUserId) return -1;
    if (b.user_id === currentUserId) return 1;
    if (a.is_owner !== b.is_owner) return a.is_owner ? -1 : 1;
    return a.display_name.localeCompare(b.display_name);
  });
}

export function subscribeToActiveUsers(
  initial: {
    userId: string;
    displayName: string;
    email: string;
    avatarUrl: string | null;
    coverUrl?: string;
    bannerTone?: BannerTone;
    isOwner: boolean;
    isDeveloper?: boolean;
    isVerified: boolean;
    activeSection: WorkspaceSection;
    device: 'Mobile' | 'Desktop';
  },
  onUsers: (users: OnlineUserPresence[]) => void,
  onConnectionState?: (connected: boolean) => void,
): PresenceController {
  const startedAt = new Date().toISOString();
  let currentDisplayName = initial.displayName;
  let currentAvatarUrl = initial.avatarUrl;
  let currentCoverUrl = initial.coverUrl ?? '';
  let currentBannerTone: BannerTone = initial.bannerTone ?? 'maroon';
  let currentSection = initial.activeSection;
  let currentDevice = initial.device;
  let currentDeveloper = Boolean(initial.isDeveloper);
  let currentVerified = initial.isVerified;
  let isDisposed = false;
  let isSubscribed = false;
  let channel: RealtimeChannel | null = null;

  const buildPayload = (): RawPresenceMeta => ({
    user_id: initial.userId,
    display_name: currentDisplayName,
    email: '',
    avatar_url: currentAvatarUrl,
    cover_url: currentCoverUrl,
    banner_tone: currentBannerTone,
    is_owner: initial.isOwner,
    is_developer: currentDeveloper,
    is_verified: currentVerified,
    active_section: currentSection,
    device: currentDevice,
    online_at: startedAt,
    last_seen_at: new Date().toISOString(),
  });

  const emitUsers = () => {
    if (isDisposed || !channel) return;
    onUsers(extractUsersFromState(channel, initial.userId));
  };

  void (async () => {
    if (activePresenceTeardown) {
      try {
        await activePresenceTeardown;
      } catch {
        // Ignore prior teardown errors
      }
    }
    if (isDisposed) return;

    await forceRemoveStalePresenceChannels();
    if (isDisposed) return;

    const nextChannel = supabase.channel(PRESENCE_CHANNEL_NAME, {
      config: {
        presence: {
          key: initial.userId,
        },
      },
    });

    if (isDisposed) {
      try {
        await supabase.removeChannel(nextChannel);
      } catch {
        // Ignore
      }
      return;
    }

    channel = nextChannel;

    nextChannel
      .on('presence', { event: 'sync' }, emitUsers)
      .on('presence', { event: 'join' }, emitUsers)
      .on('presence', { event: 'leave' }, emitUsers)
      .subscribe((status) => {
        if (isDisposed) return;
        if (status === 'SUBSCRIBED') {
          isSubscribed = true;
          onConnectionState?.(true);
          void nextChannel.track(buildPayload());
          emitUsers();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          isSubscribed = false;
          onConnectionState?.(false);
        }
      });
  })();

  // Optimistic self entry until SUBSCRIBED confirms
  onUsers([
    {
      user_id: initial.userId,
      display_name: currentDisplayName,
      email: '',
      avatar_url: currentAvatarUrl,
      cover_url: currentCoverUrl,
      banner_tone: currentBannerTone,
      is_owner: initial.isOwner,
      is_developer: currentDeveloper,
      is_verified: currentVerified,
      active_section: currentSection,
      device: currentDevice,
      online_at: startedAt,
      last_seen_at: startedAt,
      session_count: 1,
    },
  ]);

  const heartbeatId = window.setInterval(() => {
    if (!isDisposed && isSubscribed && channel && document.visibilityState === 'visible') {
      void channel.track(buildPayload());
    }
  }, 25000);

  const handleVisibility = () => {
    if (!isDisposed && isSubscribed && channel && document.visibilityState === 'visible') {
      void channel.track(buildPayload());
    }
  };
  document.addEventListener('visibilitychange', handleVisibility);

  const handleUnload = () => {
    if (!isDisposed && channel) {
      try {
        void channel.untrack();
      } catch {
        // Ignore
      }
    }
  };
  window.addEventListener('beforeunload', handleUnload);
  window.addEventListener('pagehide', handleUnload);

  return {
    updateIdentity(displayName, avatarUrl, coverUrl, bannerTone) {
      currentDisplayName = displayName;
      currentAvatarUrl = avatarUrl;
      if (coverUrl !== undefined) currentCoverUrl = coverUrl;
      if (bannerTone !== undefined) currentBannerTone = bannerTone;
      if (!isDisposed && isSubscribed && channel) {
        void channel.track(buildPayload());
      }
      emitUsers();
    },
    updateActivity(section, device) {
      currentSection = section;
      currentDevice = device;
      if (!isDisposed && isSubscribed && channel) {
        void channel.track(buildPayload());
      }
    },
    updateVerification(isVerified) {
      currentVerified = isVerified;
      if (!isDisposed && isSubscribed && channel) {
        void channel.track(buildPayload());
      }
      emitUsers();
    },
    updateDeveloper(isDeveloper) {
      currentDeveloper = isDeveloper;
      if (!isDisposed && isSubscribed && channel) {
        void channel.track(buildPayload());
      }
      emitUsers();
    },
    refreshSync() {
      if (!isDisposed && isSubscribed && channel) {
        void channel.track(buildPayload());
      }
      emitUsers();
    },
    async cleanup() {
      if (isDisposed) return;
      isDisposed = true;
      isSubscribed = false;
      window.clearInterval(heartbeatId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('beforeunload', handleUnload);
      window.removeEventListener('pagehide', handleUnload);

      const activeChannel = channel;
      channel = null;

      const teardownTask = (async () => {
        if (activeChannel) {
          try {
            await activeChannel.untrack();
          } catch {
            // Ignore untrack failures on teardown
          }
          try {
            await supabase.removeChannel(activeChannel);
          } catch {
            // Ignore remove failures
          }
          try {
            if (supabase.getChannels().includes(activeChannel)) {
              activeChannel.teardown();
            }
          } catch {
            // Ignore teardown fallback failures
          }
        }
      })();

      activePresenceTeardown = teardownTask;
      try {
        await teardownTask;
      } finally {
        if (activePresenceTeardown === teardownTask) {
          activePresenceTeardown = null;
        }
      }
    },
  };
}
