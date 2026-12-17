import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../supabaseClient';

export const MESSENGER_REACTION_EMOJIS = ['❤️', '😂', '😮', '😢', '😡', '👍'] as const;
export const EXTRA_REACTION_EMOJIS = ['🔥', '🎉', '👏', '🙏', '💯', '👀'] as const;

export type MessageReactionScope = 'dm' | 'world';

export interface MessageReactor {
  userId: string;
  userName: string;
  reactedAt: string;
}

export type MessageReactionBuckets = Record<string, MessageReactor[]>;
export type AllMessageReactionsStore = Record<string, MessageReactionBuckets>;

export interface GroupedReactionSummary {
  emoji: string;
  count: number;
  reactors: MessageReactor[];
  viewerReacted: boolean;
}

export interface MessageReactionsSummary {
  totalCount: number;
  viewerEmoji: string | null;
  groups: GroupedReactionSummary[];
}

interface ReactionBroadcastDelta {
  key: string;
  userId: string;
  userName: string;
  emoji: string;
  action: 'set' | 'remove';
  reactedAt: string;
}

const STORAGE_KEY = 'onewall_message_reactions_v1';
const LOCAL_EVENT = 'onewall:message-reactions';
const CHANNEL_NAME = 'onewall-message-reactions-v1';
const MAX_STORED_MESSAGE_KEYS = 1500;

function makeKey(scope: MessageReactionScope, messageId: string): string {
  return `${scope}:${messageId}`;
}

function readStore(): AllMessageReactionsStore {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as AllMessageReactionsStore;
  } catch {
    return {};
  }
}

function pruneStore(store: AllMessageReactionsStore): AllMessageReactionsStore {
  const keys = Object.keys(store);
  if (keys.length <= MAX_STORED_MESSAGE_KEYS) return store;
  const trimmed: AllMessageReactionsStore = {};
  for (const k of keys.slice(keys.length - MAX_STORED_MESSAGE_KEYS)) {
    trimmed[k] = store[k];
  }
  return trimmed;
}

function writeStore(next: AllMessageReactionsStore, emitLocal = true): void {
  if (typeof window === 'undefined') return;
  const pruned = pruneStore(next);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(pruned));
    if (emitLocal) {
      window.dispatchEvent(new CustomEvent(LOCAL_EVENT, { detail: pruned }));
    }
  } catch {
    // Ignore localStorage quota failures
  }
}

function applyDeltaToStore(
  store: AllMessageReactionsStore,
  delta: ReactionBroadcastDelta,
): AllMessageReactionsStore {
  const existingBuckets = store[delta.key] ? { ...store[delta.key] } : {};
  const nextBuckets: MessageReactionBuckets = {};

  // Messenger rule: one reaction per user per message (remove user from all existing emojis)
  for (const [emoji, list] of Object.entries(existingBuckets)) {
    const filtered = Array.isArray(list)
      ? list.filter((r) => r.userId !== delta.userId)
      : [];
    if (filtered.length > 0) {
      nextBuckets[emoji] = filtered;
    }
  }

  if (delta.action === 'set') {
    const current = nextBuckets[delta.emoji] ? [...nextBuckets[delta.emoji]] : [];
    current.push({
      userId: delta.userId,
      userName: delta.userName,
      reactedAt: delta.reactedAt,
    });
    nextBuckets[delta.emoji] = current;
  }

  const nextStore = { ...store };
  if (Object.keys(nextBuckets).length === 0) {
    delete nextStore[delta.key];
  } else {
    nextStore[delta.key] = nextBuckets;
  }
  return nextStore;
}

function mergeSnapshots(
  localStore: AllMessageReactionsStore,
  remoteStore: AllMessageReactionsStore,
): AllMessageReactionsStore {
  const merged: AllMessageReactionsStore = { ...localStore };
  for (const [msgKey, remoteBuckets] of Object.entries(remoteStore)) {
    if (!remoteBuckets || typeof remoteBuckets !== 'object') continue;
    const combinedByUser = new Map<string, { emoji: string; reactor: MessageReactor }>();

    const localBuckets = merged[msgKey];
    if (localBuckets && typeof localBuckets === 'object') {
      for (const [emoji, list] of Object.entries(localBuckets)) {
        if (!Array.isArray(list)) continue;
        for (const r of list) {
          if (!r?.userId) continue;
          combinedByUser.set(r.userId, { emoji, reactor: r });
        }
      }
    }

    for (const [emoji, list] of Object.entries(remoteBuckets)) {
      if (!Array.isArray(list)) continue;
      for (const r of list) {
        if (!r?.userId) continue;
        const existing = combinedByUser.get(r.userId);
        if (!existing || r.reactedAt > existing.reactor.reactedAt) {
          combinedByUser.set(r.userId, { emoji, reactor: r });
        }
      }
    }

    if (combinedByUser.size > 0) {
      const rebuilt: MessageReactionBuckets = {};
      for (const { emoji, reactor } of combinedByUser.values()) {
        if (!rebuilt[emoji]) rebuilt[emoji] = [];
        rebuilt[emoji].push(reactor);
      }
      merged[msgKey] = rebuilt;
    }
  }
  return merged;
}

export function summarizeReactionBuckets(
  buckets: MessageReactionBuckets | undefined,
  currentUserId: string,
): MessageReactionsSummary {
  if (!buckets) {
    return { totalCount: 0, viewerEmoji: null, groups: [] };
  }

  let viewerEmoji: string | null = null;
  let totalCount = 0;
  const groups: GroupedReactionSummary[] = [];

  for (const [emoji, reactors] of Object.entries(buckets)) {
    if (!Array.isArray(reactors) || reactors.length === 0) continue;
    const viewerReacted = reactors.some((r) => r.userId === currentUserId);
    if (viewerReacted) viewerEmoji = emoji;
    totalCount += reactors.length;
    groups.push({
      emoji,
      count: reactors.length,
      reactors,
      viewerReacted,
    });
  }

  groups.sort((a, b) => b.count - a.count);
  return { totalCount, viewerEmoji, groups };
}

export function useMessageReactions(
  scope: MessageReactionScope,
  currentUserId: string,
  currentUserName: string,
) {
  const [store, setStore] = useState<AllMessageReactionsStore>(() => readStore());
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const storeRef = useRef<AllMessageReactionsStore>(store);

  useEffect(() => {
    storeRef.current = store;
  }, [store]);

  useEffect(() => {
    const onLocal = (e: Event) => {
      const detail = (e as CustomEvent<AllMessageReactionsStore>).detail;
      if (detail && typeof detail === 'object') {
        setStore(detail);
      }
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        setStore(readStore());
      }
    };

    window.addEventListener(LOCAL_EVENT, onLocal);
    window.addEventListener('storage', onStorage);

    const channel = supabase
      .channel(CHANNEL_NAME)
      .on('broadcast', { event: 'reaction-delta' }, ({ payload }) => {
        if (!payload || typeof payload !== 'object') return;
        const delta = payload as ReactionBroadcastDelta;
        if (!delta.key || !delta.userId || !delta.emoji) return;
        setStore((prev) => {
          const next = applyDeltaToStore(prev, delta);
          writeStore(next, false);
          return next;
        });
      })
      .on('broadcast', { event: 'request-sync' }, ({ payload }) => {
        const requesterId =
          payload && typeof payload === 'object'
            ? (payload as { requesterId?: string }).requesterId
            : '';
        if (requesterId === currentUserId) return;
        const current = storeRef.current;
        if (Object.keys(current).length === 0) return;
        void channel.send({
          type: 'broadcast',
          event: 'sync-snapshot',
          payload: { store: current },
        });
      })
      .on('broadcast', { event: 'sync-snapshot' }, ({ payload }) => {
        const incoming =
          payload && typeof payload === 'object'
            ? (payload as { store?: AllMessageReactionsStore }).store
            : undefined;
        if (!incoming || typeof incoming !== 'object') return;
        setStore((prev) => {
          const merged = mergeSnapshots(prev, incoming);
          writeStore(merged, false);
          return merged;
        });
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void channel.send({
            type: 'broadcast',
            event: 'request-sync',
            payload: { requesterId: currentUserId },
          });
        }
      });

    channelRef.current = channel;

    return () => {
      channelRef.current = null;
      window.removeEventListener(LOCAL_EVENT, onLocal);
      window.removeEventListener('storage', onStorage);
      void supabase.removeChannel(channel);
    };
  }, [currentUserId]);

  const getBuckets = useCallback(
    (messageId: string): MessageReactionBuckets | undefined => {
      return store[makeKey(scope, messageId)];
    },
    [scope, store],
  );

  const getSummary = useCallback(
    (messageId: string): MessageReactionsSummary => {
      return summarizeReactionBuckets(store[makeKey(scope, messageId)], currentUserId);
    },
    [scope, store, currentUserId],
  );

  const toggleReaction = useCallback(
    (messageId: string, emoji: string) => {
      const key = makeKey(scope, messageId);
      const currentSummary = getSummary(messageId);
      const action: 'set' | 'remove' =
        currentSummary.viewerEmoji === emoji ? 'remove' : 'set';

      const delta: ReactionBroadcastDelta = {
        key,
        userId: currentUserId,
        userName: currentUserName.trim() || 'Member',
        emoji,
        action,
        reactedAt: new Date().toISOString(),
      };

      setStore((prev) => {
        const next = applyDeltaToStore(prev, delta);
        writeStore(next, true);
        return next;
      });

      const ch = channelRef.current;
      if (ch) {
        void ch.send({
          type: 'broadcast',
          event: 'reaction-delta',
          payload: delta,
        });
      }
    },
    [scope, currentUserId, currentUserName, getSummary],
  );

  return {
    getBuckets,
    getSummary,
    toggleReaction,
  };
}
