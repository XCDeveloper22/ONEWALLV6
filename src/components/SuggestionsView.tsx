import type { User } from '@supabase/supabase-js';
import {
  AlertCircle,
  ArrowBigUp,
  Bookmark,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  ImagePlus,
  Loader2,
  MessageSquarePlus,
  Paperclip,
  RefreshCw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useRef, useState } from 'react';
import {
  COMMUNITY_SETUP_SQL,
  type CommunitySetupReason,
  createSuggestion,
  deleteSuggestion,
  toggleSuggestionVote,
  updateSuggestionStatus,
} from '../services/communityService';
import {
  DOCUMENT_ACCEPT_ATTR,
  getDocumentMeta,
  uploadFeedMediaFiles,
  validateFeedFile,
} from '../services/feedService';
import { type FeatureFlags, findBlockedWordMatch } from '../services/moderationService';
import type { VerificationMap } from '../services/verificationService';
import type { SaveItemInput } from '../types/features';
import {
  SUGGESTION_CATEGORIES,
  SUGGESTION_TITLE_MAX,
  type SuggestionCategory,
  type SuggestionFilterMode,
  type SuggestionRecord,
} from '../types/community';
import { MAX_FEED_MEDIA_COUNT } from '../types/feed';
import {
  AnonymousPixelAvatar,
  getStoredAnonNickname,
  hasConfiguredAnonNickname,
  useAnonymousNickname,
} from '../lib/pixelAvatar';
import { AnonymousNicknameModal } from './AnonymousNicknameModal';
import { ExpandableText } from './ExpandableText';
import type { ResolvedMemberProfile } from './ProfileView';
import { UserBadges } from './RoleBadge';

interface SuggestionsViewProps {
  user: User;
  displayName: string;
  isOwner: boolean;
  isDeveloper?: boolean;
  isVerified: boolean;
  verificationMap: VerificationMap;
  membersMap?: Record<string, ResolvedMemberProfile>;
  developerUserIds?: string[];
  readOnlyMode?: { enabled: boolean; message: string };
  blockedWords?: string[];
  featureFlags?: FeatureFlags;
  items: SuggestionRecord[];
  isLoading: boolean;
  isRefreshing: boolean;
  setupReason: CommunitySetupReason | null;
  errorBanner: string | null;
  filterMode: SuggestionFilterMode;
  searchQuery: string;
  onFilterChange: (mode: SuggestionFilterMode) => void;
  onRefresh: () => void;
  onRetrySetup: () => void;
  onItemCreated: (item: SuggestionRecord) => void;
  onItemDeleted: (id: string) => void;
  onVoteToggled: (id: string, nextVoted: boolean) => void;
  onStatusChanged: (id: string, nextStatus: 'open' | 'done') => void;
  onServiceError: (err: unknown) => void;
  savedSourceIds?: Set<string>;
  onToggleSave?: (input: SaveItemInput) => void;
  onOpenProfile?: (userId: string) => void;
}

interface StagedFile {
  id: string;
  file: File;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

function formatDate(iso: string): string {
  if (!iso) return 'Just now';
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return 'Just now';
  }
}

export function SuggestionsView({
  user,
  displayName,
  isOwner,
  isDeveloper = false,
  isVerified,
  verificationMap,
  membersMap,
  developerUserIds = [],
  readOnlyMode,
  blockedWords = [],
  featureFlags,
  items,
  isLoading,
  isRefreshing,
  setupReason,
  errorBanner,
  filterMode,
  searchQuery,
  onFilterChange,
  onRefresh,
  onRetrySetup,
  onItemCreated,
  onItemDeleted,
  onVoteToggled,
  onStatusChanged,
  onServiceError,
  savedSourceIds,
  onToggleSave,
  onOpenProfile,
}: SuggestionsViewProps) {
  const canPostAnonymously = isOwner || featureFlags?.anonymousPosting !== false;
  const { anonNickname, hasAnonNickname } = useAnonymousNickname(user);
  const [anonModalState, setAnonModalState] = useState<{
    open: boolean;
    isFirstTime: boolean;
    onSavedCallback?: (nickname: string) => void;
  } | null>(null);
  const [category, setCategory] = useState<SuggestionCategory>('General');
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [stagedFiles, setStagedFiles] = useState<StagedFile[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [votingId, setVotingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (filterMode === 'open' && item.status !== 'open') return false;
      if (filterMode === 'done' && item.status !== 'done') return false;
      if (filterMode === 'mine' && item.user_id !== user.id) return false;
      if (!q) return true;
      const resolvedSearchAuthor = item.is_anonymous
        ? item.user_id === user.id && anonNickname
          ? anonNickname
          : item.author_name || 'Anonymous'
        : item.user_id === user.id
          ? displayName
          : membersMap?.[item.user_id]?.display_name?.trim() || item.author_name;
      return (
        item.title.toLowerCase().includes(q) ||
        item.details.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        resolvedSearchAuthor.toLowerCase().includes(q)
      );
    });
  }, [items, filterMode, searchQuery, user.id, displayName, anonNickname, membersMap]);

  const openCount = useMemo(() => items.filter((i) => i.status === 'open').length, [items]);
  const doneCount = useMemo(() => items.filter((i) => i.status === 'done').length, [items]);
  const totalVotes = useMemo(
    () => items.reduce((sum, item) => sum + (item.vote_count || 0), 0),
    [items],
  );

  function handleAddFiles(fileList: FileList | null) {
    if (!fileList) return;
    setFormError(null);
    const incoming = Array.from(fileList);
    const slots = MAX_FEED_MEDIA_COUNT - stagedFiles.length;
    if (slots <= 0) {
      setFormError(`Up to ${MAX_FEED_MEDIA_COUNT} attachments allowed.`);
      return;
    }

    const next: StagedFile[] = [];
    for (const file of incoming.slice(0, slots)) {
      const check = validateFeedFile(file);
      if ('error' in check) {
        setFormError(check.error);
        continue;
      }
      next.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
      });
    }
    if (next.length > 0) {
      setStagedFiles((prev) => [...prev, ...next]);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    if (!isOwner && readOnlyMode?.enabled) {
      setFormError(readOnlyMode.message || 'Community is currently in read-only mode.');
      return;
    }
    if (!title.trim()) {
      setFormError('Please enter a short title for your suggestion.');
      return;
    }
    if (!isOwner && blockedWords.length > 0) {
      const blockedMatch = findBlockedWordMatch(`${title} ${details}`, blockedWords);
      if (blockedMatch) {
        setFormError(`Suggestion blocked by keyword filter ("${blockedMatch}").`);
        return;
      }
    }

    const useAnon = canPostAnonymously && isAnonymous;
    if (useAnon && !hasConfiguredAnonNickname(user.id, user)) {
      setAnonModalState({
        open: true,
        isFirstTime: true,
        onSavedCallback: (savedNick) => {
          void executeSubmit(savedNick);
        },
      });
      return;
    }

    await executeSubmit();
  }

  async function executeSubmit(overrideAnonName?: string) {
    if (isSubmitting) return;
    const useAnon = canPostAnonymously && isAnonymous;
    setIsSubmitting(true);
    setFormError(null);
    try {
      const uploaded =
        stagedFiles.length > 0
          ? await uploadFeedMediaFiles(
              user.id,
              stagedFiles.map((s) => s.file),
            )
          : [];

      const anonName =
        overrideAnonName || getStoredAnonNickname(user.id, user) || anonNickname || 'Anonymous';
      const created = await createSuggestion({
        userId: user.id,
        authorName: useAnon ? anonName : displayName,
        isAnonymous: useAnon,
        category,
        title,
        details,
        attachments: uploaded,
      });

      setTitle('');
      setDetails('');
      setIsAnonymous(false);
      setStagedFiles([]);
      onItemCreated(created);
    } catch (error) {
      if (error instanceof Error && error.name === 'CommunitySetupError') {
        onServiceError(error);
      } else {
        setFormError(error instanceof Error ? error.message : 'Failed to submit suggestion.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleToggleVote(item: SuggestionRecord) {
    if (votingId) return;
    setVotingId(item.id);
    const nextVoted = !item.viewer_has_voted;
    onVoteToggled(item.id, nextVoted);
    try {
      await toggleSuggestionVote(item.id, user.id, item.viewer_has_voted);
    } catch (error) {
      onVoteToggled(item.id, item.viewer_has_voted);
      onServiceError(error);
    } finally {
      setVotingId(null);
    }
  }

  async function handleToggleStatus(item: SuggestionRecord) {
    const nextStatus = item.status === 'done' ? 'open' : 'done';
    onStatusChanged(item.id, nextStatus);
    try {
      await updateSuggestionStatus(item.id, nextStatus);
    } catch (error) {
      onStatusChanged(item.id, item.status);
      onServiceError(error);
    }
  }

  async function handleDelete(item: SuggestionRecord) {
    if (deletingId) return;
    setDeletingId(item.id);
    try {
      await deleteSuggestion(item);
      setConfirmDeleteId(null);
      onItemDeleted(item.id);
    } catch (error) {
      onServiceError(error);
    } finally {
      setDeletingId(null);
    }
  }

  async function handleCopySql() {
    try {
      await navigator.clipboard.writeText(COMMUNITY_SETUP_SQL);
      setCopiedSql(true);
      window.setTimeout(() => setCopiedSql(false), 2000);
    } catch {
      setCopiedSql(false);
    }
  }

  if (setupReason !== null) {
    if (!isOwner) {
      return (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: EASE_OUT_EXPO }}
          className="flex-1 overflow-y-auto px-4 sm:px-6 py-8 flex items-center justify-center"
        >
          <div className="max-w-md w-full glass-modal rounded-3xl p-6 sm:p-8 space-y-4 text-center">
            <h2 className="font-serif text-xl font-semibold text-zinc-900 dark:text-white">
              Ideas Box Unavailable
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-200 leading-relaxed">
              This section is currently being prepared by the administrator. Please check back soon.
            </p>
            <button
              type="button"
              onClick={onRetrySetup}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 rounded-xl transition-all cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>
        </motion.div>
      );
    }

    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: EASE_OUT_EXPO }}
        className="flex-1 overflow-y-auto px-4 sm:px-6 py-8 flex items-center justify-center"
      >
        <div className="max-w-xl w-full glass-modal rounded-3xl p-5 sm:p-8 space-y-5">
          <div>
            <h2 className="font-serif text-xl sm:text-2xl font-semibold text-zinc-900 dark:text-white mb-1.5">
              Enable Suggestion Box &amp; Lost &amp; Found in Supabase
            </h2>
            <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-200 leading-relaxed">
              Run this SQL once in your Supabase SQL Editor to create the{' '}
              <code className="font-mono text-xs sm:text-sm bg-[#F3E8EB] dark:bg-zinc-800 dark:text-rose-200 px-1.5 py-0.5 rounded">
                suggestions
              </code>
              ,{' '}
              <code className="font-mono text-xs sm:text-sm bg-[#F3E8EB] dark:bg-zinc-800 dark:text-rose-200 px-1.5 py-0.5 rounded">
                suggestion_votes
              </code>
              , and{' '}
              <code className="font-mono text-xs sm:text-sm bg-[#F3E8EB] dark:bg-zinc-800 dark:text-rose-200 px-1.5 py-0.5 rounded">
                lost_found_items
              </code>{' '}
              tables:
            </p>
          </div>

          <div className="relative">
            <pre className="p-4 bg-[#240912] text-rose-50 text-xs sm:text-sm font-mono rounded-xl overflow-x-auto leading-relaxed max-h-64 sm:max-h-72">
              {COMMUNITY_SETUP_SQL}
            </pre>
            <button
              type="button"
              onClick={handleCopySql}
              className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs sm:text-sm font-medium text-rose-100 bg-[#4C0519] hover:bg-[#6D102A] rounded-lg transition-colors cursor-pointer"
            >
              {copiedSql ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy SQL</span>
                </>
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={onRetrySetup}
            className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 rounded-lg transition-all cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>I ran the SQL — Retry</span>
          </button>
        </div>
      </motion.div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden bg-transparent">
      {/* Left Sidebar: Search · Filters · Composer */}
      <aside className="w-full lg:w-80 xl:w-[370px] lg:shrink-0 glass-bar lg:bg-white/55 dark:lg:bg-zinc-950/45 border-b lg:border-b-0 lg:border-r border-black/[0.06] dark:border-white/[0.08] p-3.5 sm:p-5 space-y-3 sm:space-y-4 lg:overflow-y-auto">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#1C1014] dark:text-white">Ideas Box</h1>
            <p className="text-xs sm:text-sm text-[#6B5058] dark:text-zinc-200 mt-0.5">
              {totalVotes} total upvotes · {openCount} open
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            aria-label="Refresh suggestions"
            className="w-11 h-11 lg:w-10 lg:h-10 rounded-full glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 text-[#4C0519] dark:text-white inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-60 shrink-0"
          >
            <RefreshCw
              className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-[#881337] dark:text-rose-300' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>

        <div
          className="grid grid-cols-2 min-[360px]:grid-cols-4 lg:grid-cols-2 gap-1.5"
          role="tablist"
          aria-label="Filter suggestions"
        >
          {(
            [
              { id: 'all', label: `All (${items.length})`, shortLabel: 'All' },
              { id: 'open', label: `Open (${openCount})`, shortLabel: 'Open' },
              { id: 'done', label: `Done (${doneCount})`, shortLabel: 'Done' },
              { id: 'mine', label: 'My Ideas', shortLabel: 'Mine' },
            ] as const
          ).map((tab) => {
            const active = filterMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onFilterChange(tab.id)}
                className={`px-3 py-2 min-h-[40px] text-xs sm:text-sm font-semibold rounded-xl transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-white/85 dark:bg-zinc-800/85 text-[#881337] dark:text-rose-300 shadow-xs'
                    : 'glass-subtle text-[#5C434B] dark:text-zinc-100 hover:text-[#1C1014] dark:hover:text-white'
                }`}
              >
                <span className="lg:hidden">{tab.shortLabel}</span>
                <span className="hidden lg:inline">{tab.label}</span>
              </button>
            );
          })}
        </div>

        <motion.form
          onSubmit={handleSubmit}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
          className="pt-3 border-t border-black/[0.06] dark:border-white/[0.08] space-y-3"
        >
          <div className="flex items-center gap-2">
            <MessageSquarePlus className="w-5 h-5 text-[#881337] dark:text-rose-300" aria-hidden="true" />
            <h2 className="text-base font-bold text-[#1C1014] dark:text-white">Submit an Idea</h2>
          </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs sm:text-sm font-semibold text-[#5C434B] dark:text-zinc-200 mb-1">
                    Suggestion title
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value.slice(0, SUGGESTION_TITLE_MAX))}
                    placeholder="e.g., Add more charging outlets in Study Hall"
                    aria-label="Suggestion title"
                    disabled={isSubmitting}
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm sm:text-[15px] font-medium glass-input rounded-xl text-zinc-900 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-300 focus:border-[#881337] dark:focus:border-rose-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-semibold text-[#5C434B] dark:text-zinc-200 mb-1">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as SuggestionCategory)}
                    aria-label="Suggestion category"
                    disabled={isSubmitting}
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm sm:text-[15px] glass-input rounded-xl text-zinc-800 dark:text-white focus:border-[#881337] dark:focus:border-rose-400 focus:outline-none cursor-pointer"
                  >
                    {SUGGESTION_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs sm:text-sm font-semibold text-[#5C434B] dark:text-zinc-200 mb-1">
                    Details
                  </label>
                  <textarea
                    value={details}
                    onChange={(e) => setDetails(e.target.value)}
                    rows={4}
                    placeholder="Describe your idea or feedback in detail..."
                    aria-label="Suggestion details"
                    disabled={isSubmitting}
                    className="w-full px-3.5 py-2.5 text-sm sm:text-[15px] leading-relaxed glass-input rounded-xl text-zinc-900 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-300 focus:border-[#881337] dark:focus:border-rose-400 focus:outline-none resize-none"
                  />
                </div>
              </div>

              {stagedFiles.length > 0 && (
                <div className="space-y-1.5">
                  {stagedFiles.map((sf) => {
                    const isMedia =
                      sf.file.type.startsWith('image/') ||
                      sf.file.type.startsWith('video/') ||
                      /\.(jpg|jpeg|png|webp|gif|avif|heic|mp4|webm|mov|m4v|ogv|ogg)$/i.test(
                        sf.file.name,
                      );
                    const isVideo =
                      sf.file.type.startsWith('video/') ||
                      /\.(mp4|webm|mov|m4v|ogv|ogg)$/i.test(sf.file.name);
                    return (
                      <div
                        key={sf.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl glass-subtle text-xs sm:text-sm"
                      >
                        <span className="truncate font-medium text-zinc-800 dark:text-white">
                          {isMedia ? (isVideo ? 'Video attached' : 'Photo attached') : sf.file.name}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setStagedFiles((prev) => prev.filter((item) => item.id !== sf.id))
                          }
                          className="text-zinc-400 dark:text-zinc-300 hover:text-red-700 dark:hover:text-red-400 p-1 cursor-pointer"
                          aria-label={isMedia ? 'Remove media' : `Remove ${sf.file.name}`}
                        >
                          <X className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {formError && (
                <p
                  role="alert"
                  className="text-xs sm:text-sm text-red-700 dark:text-red-200 bg-red-50/90 dark:bg-red-950/60 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2"
                >
                  {formError}
                </p>
              )}

              <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.08] space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={imageInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      handleAddFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />
                  <input
                    ref={docInputRef}
                    type="file"
                    accept={DOCUMENT_ACCEPT_ATTR}
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      handleAddFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />

                  <button
                    type="button"
                    onClick={() => imageInputRef.current?.click()}
                    disabled={isSubmitting || stagedFiles.length >= MAX_FEED_MEDIA_COUNT}
                    className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs sm:text-sm font-medium text-zinc-700 dark:text-zinc-100 hover:text-[#4C0519] dark:hover:text-white glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 rounded-xl transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <ImagePlus className="w-4 h-4 text-[#881337] dark:text-rose-300" aria-hidden="true" />
                    <span>Photo</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => docInputRef.current?.click()}
                    disabled={isSubmitting || stagedFiles.length >= MAX_FEED_MEDIA_COUNT}
                    className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs sm:text-sm font-medium text-zinc-700 dark:text-zinc-100 hover:text-[#4C0519] dark:hover:text-white glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 rounded-xl transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <Paperclip className="w-4 h-4 text-[#881337] dark:text-rose-300" aria-hidden="true" />
                    <span>File</span>
                  </button>

                  <label
                    className={`inline-flex items-center gap-2 px-2 py-1.5 text-xs sm:text-sm font-medium select-none ${
                      canPostAnonymously
                        ? 'text-zinc-700 dark:text-zinc-100 cursor-pointer'
                        : 'text-zinc-400 dark:text-zinc-500 cursor-not-allowed'
                    }`}
                    title={
                      canPostAnonymously
                        ? 'Post with your anonymous nickname and pixel avatar'
                        : 'Anonymous posting disabled by Admin'
                    }
                  >
                    <input
                      type="checkbox"
                      checked={canPostAnonymously && isAnonymous}
                      disabled={!canPostAnonymously || isSubmitting}
                      onChange={(e) => {
                        if (!canPostAnonymously) return;
                        const nextChecked = e.target.checked;
                        if (nextChecked && !hasConfiguredAnonNickname(user.id, user)) {
                          setAnonModalState({
                            open: true,
                            isFirstTime: true,
                            onSavedCallback: () => setIsAnonymous(true),
                          });
                          return;
                        }
                        setIsAnonymous(nextChecked);
                      }}
                      className="w-4 h-4 accent-[#881337] rounded cursor-pointer disabled:cursor-not-allowed"
                    />
                    <span>
                      {canPostAnonymously && isAnonymous && anonNickname
                        ? `Anonymous (${anonNickname})`
                        : 'Anonymous'}
                    </span>
                  </label>
                  {canPostAnonymously && isAnonymous && (
                    <button
                      type="button"
                      onClick={() =>
                        setAnonModalState({
                          open: true,
                          isFirstTime: !hasAnonNickname,
                        })
                      }
                      className="text-xs font-semibold text-[#881337] dark:text-rose-300 hover:underline cursor-pointer"
                    >
                      Edit nickname
                    </button>
                  )}
                </div>

                <motion.button
                  type="submit"
                  disabled={isSubmitting || !title.trim()}
                  whileTap={{ scale: 0.97 }}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm sm:text-[15px] font-semibold text-white bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 rounded-xl transition-all whitespace-nowrap cursor-pointer disabled:opacity-50 shadow-xs"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Submitting...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" aria-hidden="true" />
                      <span>Submit suggestion</span>
                    </>
                  )}
                </motion.button>
              </div>
        </motion.form>
      </aside>

      {/* Right Fullscreen Ideas Feed */}
      <div className="lg:flex-1 min-w-0 lg:min-h-0 lg:overflow-y-auto p-4 sm:p-6 space-y-4">
        {errorBanner && (
          <div
            role="alert"
            className="flex items-start gap-2.5 px-4 py-3 bg-red-50/90 dark:bg-red-950/60 border border-red-200 dark:border-red-900 rounded-xl text-sm text-red-700 dark:text-red-200"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{errorBanner}</span>
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg sm:text-xl font-bold text-[#1C1014] dark:text-white">
            Community Ideas{' '}
            <span className="text-sm font-mono font-semibold text-[#6B5058] dark:text-zinc-200 tabular-nums">
              ({filteredItems.length})
            </span>
          </h2>
        </div>
            {isLoading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-36 glass-surface rounded-2xl"
                  />
                ))}
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="glass-surface rounded-2xl px-6 py-14 text-center">
                <div className="w-12 h-12 rounded-2xl glass-subtle flex items-center justify-center mx-auto mb-4">
                  <MessageSquarePlus className="w-6 h-6 text-[#881337] dark:text-rose-300" aria-hidden="true" />
                </div>
                <h2 className="font-serif text-xl sm:text-2xl font-semibold text-zinc-900 dark:text-white mb-1.5">
                  {items.length === 0 ? 'No suggestions yet' : 'No matching suggestions'}
                </h2>
                <p className="text-sm sm:text-base text-zinc-500 dark:text-zinc-200">
                  {items.length === 0
                    ? 'Be the first to drop an idea in the ONEWALL suggestion box.'
                    : 'Try changing your filter or search query.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <AnimatePresence initial={false}>
                  {filteredItems.map((item) => {
                    const isOwn = item.user_id === user.id;
                    const rawAnonName = item.author_name?.trim() || '';
                    const anonDisplayName =
                      isOwn && anonNickname
                        ? anonNickname
                        : rawAnonName && rawAnonName !== 'Anonymous'
                          ? rawAnonName
                          : 'Anonymous';
                    const resolvedPublicAuthorName = isOwn
                      ? displayName
                      : membersMap?.[item.user_id]?.display_name?.trim() ||
                        item.author_name ||
                        'Member';
                    const authorLabel = item.is_anonymous
                      ? isOwn
                        ? `${anonDisplayName} (You)`
                        : anonDisplayName
                      : isOwn
                        ? `${displayName} (You)`
                        : resolvedPublicAuthorName;

                    return (
                      <motion.article
                        key={item.id}
                        layout="position"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.98 }}
                        transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                        className="glass-surface rounded-2xl p-4 sm:p-5 flex gap-3.5 sm:gap-4"
                      >
                        {/* Upvote Control */}
                        <button
                          type="button"
                          onClick={() => handleToggleVote(item)}
                          disabled={votingId === item.id}
                          aria-pressed={item.viewer_has_voted}
                          aria-label={item.viewer_has_voted ? 'Remove upvote' : 'Upvote suggestion'}
                          className={`self-start min-w-[54px] min-h-[60px] px-2.5 py-2 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all shrink-0 cursor-pointer ${
                            item.viewer_has_voted
                              ? 'bg-gradient-to-b from-[#580B1F] to-[#9F1239] border border-[#881337] text-white shadow-xs'
                              : 'glass-subtle text-zinc-700 dark:text-zinc-100 hover:border-[#881337]/50 dark:hover:border-rose-400 hover:text-[#4C0519] dark:hover:text-white'
                          }`}
                        >
                          <ArrowBigUp
                            className={`w-5 h-5 ${item.viewer_has_voted ? 'fill-white' : ''}`}
                            aria-hidden="true"
                          />
                          <span className="text-xs sm:text-sm font-mono font-bold tabular-nums">
                            {item.vote_count}
                          </span>
                        </button>

                        {/* Content */}
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-start justify-between gap-2.5">
                            <div className="min-w-0 flex-1">
                              <h3 className="text-base sm:text-lg font-semibold text-zinc-900 dark:text-white leading-snug">
                                {item.title}
                              </h3>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[13px] font-mono text-zinc-500 dark:text-zinc-200 tabular-nums">
                                <span className="text-[#881337] dark:text-rose-300 font-semibold">{item.category}</span>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1.5 flex-wrap">
                                  {item.is_anonymous && (
                                    <AnonymousPixelAvatar
                                      seedId={item.user_id || item.id}
                                      alt={anonDisplayName}
                                      className="w-5 h-5 rounded-full border border-[#F6DF8D]/40 bg-[#1A102B]"
                                    />
                                  )}
                                  <span>{authorLabel}</span>
                                  {item.is_anonymous && isOwner && (
                                    <button
                                      type="button"
                                      onClick={() => onOpenProfile?.(item.user_id)}
                                      className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-[10px] font-mono font-semibold text-amber-950 hover:bg-amber-200 cursor-pointer"
                                      title="Admin view: real anonymous poster"
                                    >
                                      Admin: {membersMap?.[item.user_id]?.display_name || `User ${item.user_id.slice(0, 8)}`}
                                    </button>
                                  )}
                                  {!item.is_anonymous && (
                                    <UserBadges
                                      isOwner={
                                        Boolean(verificationMap[item.user_id]?.is_owner) ||
                                        (isOwn && isOwner)
                                      }
                                      isDeveloper={
                                        Boolean(verificationMap[item.user_id]?.is_developer) ||
                                        Boolean(membersMap?.[item.user_id]?.is_developer) ||
                                        developerUserIds.includes(item.user_id) ||
                                        (isOwn && isDeveloper)
                                      }
                                      isVerified={
                                        Boolean(verificationMap[item.user_id]?.is_verified) ||
                                        (isOwn && isVerified)
                                      }
                                      compact
                                    />
                                  )}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{formatDate(item.created_at)}</span>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={
                                    item.status === 'done'
                                      ? 'text-emerald-700 dark:text-emerald-300 font-semibold'
                                      : 'text-zinc-600 dark:text-zinc-200'
                                  }
                                >
                                  {item.status === 'done' ? 'Completed' : 'Open'}
                                </span>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              {onToggleSave && (() => {
                                const isSaved = Boolean(savedSourceIds?.has(`idea:${item.id}`));
                                return (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onToggleSave({
                                        item_type: 'idea',
                                        source_id: item.id,
                                        title: item.title,
                                        excerpt: item.details || `${item.category} · ${item.vote_count} votes`,
                                        author_label: item.is_anonymous
                                          ? anonDisplayName
                                          : resolvedPublicAuthorName,
                                        thumbnail_url:
                                          item.attachments.find((a) => a.type === 'image')?.url ?? '',
                                      })
                                    }
                                    aria-label={isSaved ? 'Remove from Saved Posts' : 'Save idea'}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] text-[13px] font-semibold rounded-xl transition-colors cursor-pointer ${
                                      isSaved
                                        ? 'bg-[#4C0519] border border-[#4C0519] text-white'
                                        : 'glass-subtle text-[#5C434B] dark:text-zinc-100 hover:text-[#4C0519] dark:hover:text-white'
                                    }`}
                                  >
                                    <Bookmark
                                      className={`w-3.5 h-3.5 ${isSaved ? 'fill-white' : ''}`}
                                      aria-hidden="true"
                                    />
                                    <span>{isSaved ? 'Saved' : 'Save'}</span>
                                  </button>
                                );
                              })()}

                              {(isOwn || isOwner) && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleStatus(item)}
                                    title={item.status === 'done' ? 'Reopen suggestion' : 'Mark completed'}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] text-[13px] font-medium text-zinc-700 dark:text-zinc-100 hover:text-[#4C0519] dark:hover:text-white glass-subtle rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5 text-[#881337] dark:text-rose-300" aria-hidden="true" />
                                    <span>{item.status === 'done' ? 'Reopen' : 'Done'}</span>
                                  </button>

                                  {confirmDeleteId === item.id ? (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleDelete(item)}
                                        disabled={deletingId === item.id}
                                        className="px-2.5 py-1.5 min-h-[36px] text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                                      >
                                        Confirm
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteId(null)}
                                        className="px-2.5 py-1.5 min-h-[36px] text-xs text-zinc-600 dark:text-zinc-200 bg-zinc-100 dark:bg-zinc-800 rounded-lg cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(item.id)}
                                      aria-label="Delete suggestion"
                                      className="min-h-[36px] min-w-[36px] flex items-center justify-center text-zinc-400 dark:text-zinc-300 hover:text-red-700 dark:hover:text-red-400 rounded-lg cursor-pointer"
                                    >
                                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </div>

                          {item.details && (
                            <ExpandableText
                              text={item.details}
                              maxChars={280}
                              maxLines={5}
                              className="mt-2.5 text-[15px] leading-[1.45] text-zinc-700 dark:text-zinc-100"
                            />
                          )}

                          {item.attachments.length > 0 && (
                            <div className="mt-3 space-y-2">
                              {item.attachments.map((att, idx) => {
                                if (att.type === 'image') {
                                  return (
                                    <img
                                      key={`${item.id}-att-${idx}`}
                                      src={att.url}
                                      alt={att.name}
                                      referrerPolicy="no-referrer"
                                      className="max-h-64 w-full rounded-xl border border-black/10 dark:border-white/10 object-cover"
                                    />
                                  );
                                }
                                const meta = getDocumentMeta(att.name, att.ext);
                                return (
                                  <div
                                    key={`${item.id}-att-${idx}`}
                                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl glass-subtle"
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <FileText className="w-4 h-4 text-[#881337] dark:text-rose-300 shrink-0" aria-hidden="true" />
                                      <span className="text-xs sm:text-sm font-medium text-zinc-800 dark:text-white truncate">
                                        {meta.label} · {att.name}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <a
                                        href={att.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-zinc-700 dark:text-white glass-subtle rounded-md"
                                      >
                                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                                        <span>Open</span>
                                      </a>
                                      <a
                                        href={att.url}
                                        download={att.name}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-[#881337] rounded-md"
                                      >
                                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                                        <span>Save</span>
                                      </a>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </motion.article>
                    );
                  })}
                </AnimatePresence>
              </div>
            )}
      </div>

      <AnonymousNicknameModal
        isOpen={Boolean(anonModalState?.open)}
        userId={user.id}
        initialNickname={anonNickname}
        isFirstTime={Boolean(anonModalState?.isFirstTime)}
        blockedWords={isOwner ? [] : blockedWords}
        onClose={() => setAnonModalState(null)}
        onSaved={(savedNick) => {
          const cb = anonModalState?.onSavedCallback;
          setAnonModalState(null);
          cb?.(savedNick);
        }}
      />
    </div>
  );
}
