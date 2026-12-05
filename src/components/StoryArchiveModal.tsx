import type { User } from '@supabase/supabase-js';
import {
  Check,
  Clock,
  Eye,
  History,
  Loader2,
  Play,
  Repeat2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserStory,
  deleteUserStory,
  fetchArchivedStories,
  fetchMyStoryViewsSummary,
  fetchStoryViewers,
  subscribeToStoryViews,
} from '../services/storiesService';
import type { VerificationMap } from '../services/verificationService';
import {
  isVideoStory,
  type StoryBackdropTone,
  type StoryViewRecord,
  type UserStoryRecord,
} from '../types/stories';
import type { ResolvedMemberProfile } from './ProfileView';
import { UserBadges } from './RoleBadge';
import { useToast } from './ToastProvider';

interface StoryArchiveModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User;
  displayName: string;
  avatarUrl: string | null;
  isOwner: boolean;
  isVerified: boolean;
  verificationMap?: VerificationMap;
  membersMap?: Record<string, ResolvedMemberProfile>;
  developerUserIds?: string[];
  onOpenProfile?: (userId: string) => void;
  onStoryCreated?: (story: UserStoryRecord) => void;
  onStoryDeleted?: (storyId: string) => void;
}

function getStoryBgClass(tone: StoryBackdropTone): string {
  if (tone === 'crimson') return 'from-[#4C0519] via-[#881337] to-[#280611]';
  if (tone === 'cobalt') return 'from-[#0F172A] via-[#1D4ED8] to-[#1E1B4B]';
  if (tone === 'emerald') return 'from-[#052E16] via-[#047857] to-[#064E3B]';
  if (tone === 'plum') return 'from-[#2E1065] via-[#7E22CE] to-[#1E1B4B]';
  return 'from-zinc-950 via-zinc-900 to-black';
}

function formatArchiveDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return 'Archived';
  }
}

function formatShortTime(iso: string): string {
  try {
    const d = new Date(iso);
    const diffMs = Date.now() - d.getTime();
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return 'Just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(d);
  } catch {
    return 'Recently';
  }
}

function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'U'
  );
}

export function StoryArchiveModal({
  isOpen,
  onClose,
  user,
  displayName,
  avatarUrl,
  isOwner,
  isVerified,
  verificationMap = {},
  membersMap,
  developerUserIds = [],
  onOpenProfile,
  onStoryCreated,
  onStoryDeleted,
}: StoryArchiveModalProps) {
  const { showToast } = useToast();
  const [stories, setStories] = useState<UserStoryRecord[]>([]);
  const [viewsByStory, setViewsByStory] = useState<Record<string, StoryViewRecord[]>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [filterTab, setFilterTab] = useState<'all' | 'archived' | 'active'>('all');
  const [selectedStoryId, setSelectedStoryId] = useState<string | null>(null);
  const [selectedViewers, setSelectedViewers] = useState<StoryViewRecord[]>([]);
  const [isLoadingViewers, setIsLoadingViewers] = useState(false);
  const [isResharingId, setIsResharingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const storiesRef = useRef<UserStoryRecord[]>([]);
  const selectedStoryIdRef = useRef<string | null>(null);
  storiesRef.current = stories;
  selectedStoryIdRef.current = selectedStoryId;

  const loadArchive = useCallback(async () => {
    setIsLoading(true);
    try {
      const list = await fetchArchivedStories(user.id);
      setStories(list);
      const summary = await fetchMyStoryViewsSummary(list, user.id);
      setViewsByStory(summary);
    } finally {
      setIsLoading(false);
    }
  }, [user.id]);

  useEffect(() => {
    if (!isOpen) {
      setSelectedStoryId(null);
      setConfirmDeleteId(null);
      return;
    }
    void loadArchive();

    const unsubViews = subscribeToStoryViews((changedStoryId) => {
      void fetchMyStoryViewsSummary(storiesRef.current, user.id).then(setViewsByStory);
      const currentSelected = selectedStoryIdRef.current;
      if (currentSelected && (!changedStoryId || changedStoryId === currentSelected)) {
        void fetchStoryViewers(currentSelected, user.id, user.id).then(setSelectedViewers);
      }
    });

    return () => {
      unsubViews();
    };
  }, [isOpen, user.id, loadArchive]);

  const selectedStory = useMemo(
    () => stories.find((s) => s.id === selectedStoryId) ?? null,
    [stories, selectedStoryId],
  );

  useEffect(() => {
    if (!isOpen || !selectedStory) {
      setSelectedViewers([]);
      return;
    }
    let active = true;
    setIsLoadingViewers(true);
    void fetchStoryViewers(selectedStory.id, selectedStory.user_id, user.id)
      .then((list) => {
        if (active) setSelectedViewers(list);
      })
      .finally(() => {
        if (active) setIsLoadingViewers(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, selectedStory?.id, selectedStory?.user_id, user.id]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (selectedStoryId) {
          setSelectedStoryId(null);
          setConfirmDeleteId(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, selectedStoryId, onClose]);

  const nowMs = Date.now();
  const activeCount = useMemo(
    () => stories.filter((s) => new Date(s.expires_at).getTime() > nowMs).length,
    [stories, nowMs],
  );
  const archivedCount = stories.length - activeCount;

  const filteredStories = useMemo(() => {
    const curNow = Date.now();
    if (filterTab === 'active') {
      return stories.filter((s) => new Date(s.expires_at).getTime() > curNow);
    }
    if (filterTab === 'archived') {
      return stories.filter((s) => new Date(s.expires_at).getTime() <= curNow);
    }
    return stories;
  }, [stories, filterTab]);

  async function handleReshareToStory(story: UserStoryRecord) {
    if (isResharingId) return;
    setIsResharingId(story.id);
    try {
      const created = await createUserStory({
        userId: user.id,
        authorName: displayName,
        authorAvatar: avatarUrl ?? '',
        authorIsOwner: isOwner,
        authorIsVerified: isVerified,
        mediaUrl: story.media_url,
        mediaPath: story.media_path,
        caption: story.caption,
        bgTone: story.bg_tone,
      });
      onStoryCreated?.(created);
      setStories((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
      showToast({
        type: 'success',
        title: 'Shared to My Story',
        message: 'Your archived story is live on My Story for 24 hours.',
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Could not reshare story',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsResharingId(null);
    }
  }

  async function handleDeleteArchivedStory(story: UserStoryRecord) {
    if (deletingId) return;
    setDeletingId(story.id);
    try {
      await deleteUserStory(story, user.id, isOwner);
      setStories((prev) => prev.filter((s) => s.id !== story.id));
      onStoryDeleted?.(story.id);
      if (selectedStoryId === story.id) {
        setSelectedStoryId(null);
      }
      setConfirmDeleteId(null);
      showToast({
        type: 'info',
        title: 'Story removed',
        message: 'Story deleted from your archive.',
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Delete failed',
        message: err instanceof Error ? err.message : 'Could not delete story.',
      });
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-label="Story Archives"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[88vh] glass-panel rounded-2xl overflow-hidden flex flex-col shadow-2xl"
          >
            {/* Header */}
            <div className="px-4 sm:px-6 py-4 border-b border-black/[0.07] dark:border-white/[0.08] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#881337]/12 dark:bg-rose-500/15 text-[#881337] dark:text-rose-300 flex items-center justify-center shrink-0">
                  <History className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base sm:text-lg font-bold text-[#1C1014] dark:text-white truncate">
                    {selectedStory ? 'Archived Story Details' : 'Story Archive'}
                  </h2>
                  <p className="text-xs text-[#6B5058] dark:text-zinc-400 truncate">
                    {selectedStory
                      ? `Posted ${formatArchiveDate(selectedStory.created_at)} · Only visible to you once expired`
                      : 'Private lookback at your past 24h stories and who viewed them'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {selectedStory && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedStoryId(null);
                      setConfirmDeleteId(null);
                    }}
                    className="px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-xl glass-subtle text-[#4C0519] dark:text-zinc-200 hover:bg-white/80 dark:hover:bg-zinc-800/80 cursor-pointer"
                  >
                    All Stories
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close Story Archive"
                  className="w-9 h-9 rounded-xl glass-subtle text-[#5C434B] dark:text-zinc-300 hover:text-[#1C1014] dark:hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Filter Tabs when browsing grid */}
            {!selectedStory && (
              <div className="px-4 sm:px-6 py-2.5 border-b border-black/[0.06] dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1 p-1 rounded-xl glass-subtle">
                  {(
                    [
                      { id: 'all', label: `All (${stories.length})` },
                      { id: 'archived', label: `Archived (${archivedCount})` },
                      { id: 'active', label: `Active 24h (${activeCount})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFilterTab(tab.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer tabular-nums ${
                        filterTab === tab.id
                          ? 'bg-[#881337] text-white shadow-xs'
                          : 'text-[#5C434B] dark:text-zinc-300 hover:text-[#1C1014] dark:hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] text-[#6B5058] dark:text-zinc-400">
                  Expired stories remain private in your archive.
                </span>
              </div>
            )}

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              {selectedStory ? (
                /* Single Archived Story Inspector + Viewers List */
                <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
                  {/* Left: Story Visual Preview & Actions */}
                  <div className="md:col-span-5 space-y-3">
                    <div
                      className={`relative aspect-[9/14] max-h-[430px] mx-auto rounded-2xl overflow-hidden bg-gradient-to-b ${getStoryBgClass(
                        selectedStory.bg_tone,
                      )} border border-black/[0.08] dark:border-white/[0.14] shadow-lg flex items-center justify-center`}
                    >
                      {isVideoStory(selectedStory) ? (
                        <video
                          key={selectedStory.id}
                          src={selectedStory.media_url}
                          controls
                          playsInline
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <img
                          src={selectedStory.media_url}
                          alt={selectedStory.caption || 'Archived story'}
                          className="w-full h-full object-contain"
                        />
                      )}
                      <div className="absolute top-3 left-3 flex items-center gap-1.5 pointer-events-none">
                        {new Date(selectedStory.expires_at).getTime() > Date.now() ? (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-600/90 text-white text-[10px] font-bold uppercase tracking-wide">
                            Active 24h
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md bg-black/65 backdrop-blur-md text-white text-[10px] font-semibold">
                            Archived
                          </span>
                        )}
                      </div>
                      {selectedStory.caption && (
                        <div className="absolute bottom-3 inset-x-3 px-3 py-2 rounded-xl bg-black/65 backdrop-blur-xs text-white text-xs sm:text-sm font-medium text-center pointer-events-none">
                          {selectedStory.caption}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isResharingId === selectedStory.id}
                        onClick={() => void handleReshareToStory(selectedStory)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 min-h-[40px] rounded-xl bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                      >
                        {isResharingId === selectedStory.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Repeat2 className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>Share to My Story (24h)</span>
                      </button>

                      {confirmDeleteId === selectedStory.id ? (
                        <button
                          type="button"
                          disabled={deletingId === selectedStory.id}
                          onClick={() => void handleDeleteArchivedStory(selectedStory)}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 min-h-[40px] rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                        >
                          {deletingId === selectedStory.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>Confirm Delete</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(selectedStory.id)}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 min-h-[40px] rounded-xl glass-subtle text-red-600 dark:text-red-400 hover:bg-red-500/10 text-xs font-semibold cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Right: Facebook-style Viewers List for this Story */}
                  <div className="md:col-span-7 glass-subtle rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-black/[0.06] dark:border-white/[0.08]">
                      <div className="flex items-center gap-2">
                        <Eye
                          className="w-4 h-4 text-[#881337] dark:text-rose-400"
                          aria-hidden="true"
                        />
                        <h3 className="text-sm font-bold text-[#1C1014] dark:text-white">
                          Viewers
                        </h3>
                      </div>
                      <span className="text-xs font-mono font-semibold text-[#6B5058] dark:text-zinc-400 tabular-nums">
                        {selectedViewers.length}{' '}
                        {selectedViewers.length === 1 ? 'person' : 'people'}
                      </span>
                    </div>

                    {isLoadingViewers ? (
                      <div className="py-10 flex items-center justify-center gap-2 text-xs text-[#6B5058] dark:text-zinc-400">
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>Loading viewers...</span>
                      </div>
                    ) : selectedViewers.length === 0 ? (
                      <div className="py-10 text-center space-y-1.5">
                        <Eye
                          className="w-7 h-7 mx-auto text-[#8E737B] dark:text-zinc-500"
                          aria-hidden="true"
                        />
                        <p className="text-sm font-semibold text-[#1C1014] dark:text-zinc-200">
                          No viewers recorded yet
                        </p>
                        <p className="text-xs text-[#6B5058] dark:text-zinc-400 max-w-xs mx-auto">
                          When members open this story, their name and view time appear here for you.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-1">
                        {selectedViewers.map((viewer) => {
                          const vOwner =
                            viewer.viewer_is_owner ||
                            Boolean(verificationMap[viewer.viewer_id]?.is_owner);
                          const vDev =
                            Boolean(verificationMap[viewer.viewer_id]?.is_developer) ||
                            developerUserIds.includes(viewer.viewer_id);
                          const vVerified =
                            viewer.viewer_is_verified ||
                            Boolean(verificationMap[viewer.viewer_id]?.is_verified);

                          const resolvedViewerName =
                            viewer.viewer_id === user.id
                              ? displayName
                              : membersMap?.[viewer.viewer_id]?.display_name?.trim() ||
                                viewer.viewer_name;
                          const resolvedViewerAvatar =
                            viewer.viewer_id === user.id
                              ? avatarUrl || ''
                              : membersMap?.[viewer.viewer_id]?.avatar_url || viewer.viewer_avatar;
                          return (
                            <button
                              key={`${viewer.story_id}-${viewer.viewer_id}`}
                              type="button"
                              onClick={() => {
                                if (onOpenProfile) {
                                  onClose();
                                  onOpenProfile(viewer.viewer_id);
                                }
                              }}
                              className="w-full p-2.5 rounded-xl hover:bg-white/75 dark:hover:bg-zinc-800/75 transition-colors flex items-center justify-between gap-3 text-left cursor-pointer"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                {resolvedViewerAvatar ? (
                                  <img
                                    src={resolvedViewerAvatar}
                                    alt={resolvedViewerName}
                                    referrerPolicy="no-referrer"
                                    className="w-9 h-9 rounded-full object-cover border border-black/[0.08] dark:border-white/[0.12] shrink-0"
                                  />
                                ) : (
                                  <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#580B1F] to-[#9F1239] text-white text-xs font-bold flex items-center justify-center shrink-0">
                                    {getInitials(resolvedViewerName)}
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1 min-w-0">
                                    <span className="text-sm font-semibold text-[#1C1014] dark:text-zinc-100 truncate">
                                      {resolvedViewerName}
                                    </span>
                                    <UserBadges
                                      isOwner={vOwner}
                                      isDeveloper={vDev}
                                      isVerified={vVerified}
                                      compact
                                    />
                                  </div>
                                  <p className="text-[11px] text-[#6B5058] dark:text-zinc-400">
                                    Viewed {formatShortTime(viewer.viewed_at)}
                                  </p>
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              ) : isLoading ? (
                <div className="py-16 flex flex-col items-center justify-center gap-2 text-sm text-[#6B5058] dark:text-zinc-400">
                  <Loader2 className="w-6 h-6 animate-spin text-[#881337] dark:text-rose-400" />
                  <span>Loading your Story Archive...</span>
                </div>
              ) : filteredStories.length === 0 ? (
                <div className="py-16 text-center space-y-2.5 max-w-sm mx-auto">
                  <div className="w-12 h-12 mx-auto rounded-2xl glass-subtle flex items-center justify-center text-[#881337] dark:text-rose-400">
                    <Sparkles className="w-6 h-6" aria-hidden="true" />
                  </div>
                  <h3 className="text-base font-bold text-[#1C1014] dark:text-white">
                    {filterTab === 'active'
                      ? 'No active stories right now'
                      : filterTab === 'archived'
                        ? 'No expired archived stories yet'
                        : 'Your Story Archive is empty'}
                  </h3>
                  <p className="text-xs text-[#6B5058] dark:text-zinc-400 leading-relaxed">
                    Every photo or video you share to My Story is automatically saved here after 24 hours so
                    you can revisit memories and check who saw them.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {filteredStories.map((story) => {
                    const isActive = new Date(story.expires_at).getTime() > Date.now();
                    const isVideo = isVideoStory(story);
                    const viewerList = viewsByStory[story.id] ?? [];
                    return (
                      <button
                        key={story.id}
                        type="button"
                        onClick={() => {
                          setSelectedStoryId(story.id);
                          setConfirmDeleteId(null);
                        }}
                        className="group relative aspect-[9/14] rounded-2xl overflow-hidden bg-zinc-900 border border-black/[0.08] dark:border-white/[0.12] text-left cursor-pointer shadow-sm hover:shadow-lg transition-all"
                      >
                        {isVideo ? (
                          <video
                            src={story.media_url}
                            muted
                            playsInline
                            preload="metadata"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <img
                            src={story.media_url}
                            alt={story.caption || 'Archived story'}
                            loading="lazy"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        )}
                        <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-transparent to-black/80" />

                        <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-1">
                          <span className="px-2 py-0.5 rounded-md bg-black/55 backdrop-blur-md text-white text-[10px] font-semibold">
                            {formatArchiveDate(story.created_at)}
                          </span>
                          <div className="flex items-center gap-1">
                            {isVideo && (
                              <span
                                className="w-5 h-5 rounded-md bg-black/60 backdrop-blur-md text-white flex items-center justify-center"
                                aria-label="Video story"
                              >
                                <Play className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
                              </span>
                            )}
                            {isActive && (
                              <span className="px-1.5 py-0.5 rounded-md bg-emerald-600/90 text-white text-[9px] font-bold uppercase tracking-wide">
                                Live
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="absolute bottom-2.5 left-2.5 right-2.5 space-y-1">
                          {story.caption && (
                            <p className="text-[11px] font-medium text-white/95 line-clamp-2 leading-snug">
                              {story.caption}
                            </p>
                          )}
                          <div className="flex items-center justify-between text-[11px] font-semibold text-white/90 tabular-nums">
                            <span className="inline-flex items-center gap-1">
                              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{viewerList.length}</span>
                            </span>
                            <span className="inline-flex items-center gap-1 text-[10px] text-white/75">
                              <Clock className="w-3 h-3" aria-hidden="true" />
                              <span>{isActive ? '24h' : 'Saved'}</span>
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
