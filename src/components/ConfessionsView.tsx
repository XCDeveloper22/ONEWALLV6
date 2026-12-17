import type { User } from '@supabase/supabase-js';
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Database,
  EyeOff,
  ImagePlus,
  Loader2,
  MessageCircle,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { uploadFeedMediaFiles, validateFeedFile } from '../services/feedService';
import {
  createConfession,
  createConfessionComment,
  deleteConfession,
  deleteConfessionComment,
  FEATURES_SETUP_SQL,
  toggleConfessionReaction,
} from '../services/featuresService';
import { findBlockedWordMatch } from '../services/moderationService';
import { MAX_FEED_MEDIA_COUNT } from '../types/feed';
import {
  CONFESSION_CATEGORIES,
  CONFESSION_REACTION_OPTIONS,
  type ConfessionCategory,
  type ConfessionCommentRecord,
  type ConfessionFilterMode,
  type ConfessionReactionRecord,
  type ConfessionReactionType,
  type ConfessionRecord,
  type ConfessionSortMode,
  type SaveItemInput,
} from '../types/features';
import {
  AnonymousPixelAvatar,
  getStoredAnonNickname,
  hasConfiguredAnonNickname,
  useAnonymousNickname,
} from '../lib/pixelAvatar';
import { AdSenseUnit } from './AdSenseUnit';
import { AnonymousNicknameModal } from './AnonymousNicknameModal';
import { ExpandableText } from './ExpandableText';
import type { ResolvedMemberProfile } from './ProfileView';

interface ConfessionsViewProps {
  user: User;
  displayName: string;
  isOwner?: boolean;
  membersMap?: Record<string, ResolvedMemberProfile>;
  readOnlyMode?: { enabled: boolean; message: string };
  blockedWords?: string[];
  items: ConfessionRecord[];
  reactions: ConfessionReactionRecord[];
  comments: ConfessionCommentRecord[];
  isLoading: boolean;
  isRefreshing: boolean;
  cloudReady: boolean;
  savedSourceIds: Set<string>;
  selectedConfessionId: string | null;
  searchQuery?: string;
  onRefresh: () => void;
  onCreated: (created: ConfessionRecord, cloudReady: boolean) => void;
  onDeleted: (id: string) => void;
  onReactionsChanged: () => void;
  onCommentCreated: (comment: ConfessionCommentRecord) => void;
  onCommentDeleted: (commentId: string) => void;
  onToggleSave: (input: SaveItemInput) => void;
  onOpenProfile?: (userId: string) => void;
}

interface StagedPhoto {
  id: string;
  file: File;
  previewUrl: string;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

function formatDateTime(iso: string): string {
  if (!iso) return 'Just now';
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return 'Just now';
  }
}

export function ConfessionsView({
  user,
  displayName,
  isOwner = false,
  membersMap,
  readOnlyMode,
  blockedWords = [],
  items,
  reactions,
  comments,
  isLoading,
  isRefreshing,
  cloudReady,
  savedSourceIds,
  selectedConfessionId,
  searchQuery = '',
  onRefresh,
  onCreated,
  onDeleted,
  onReactionsChanged,
  onCommentCreated,
  onCommentDeleted,
  onToggleSave,
  onOpenProfile,
}: ConfessionsViewProps) {
  const [filterMode, setFilterMode] = useState<ConfessionFilterMode>('all');
  const [sortMode, setSortMode] = useState<ConfessionSortMode>('newest');

  const [category, setCategory] = useState<ConfessionCategory>('Thoughts');
  const [content, setContent] = useState('');
  const [photos, setPhotos] = useState<StagedPhoto[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [openCommentsById, setOpenCommentsById] = useState<Record<string, boolean>>({});
  const [commentDraftById, setCommentDraftById] = useState<Record<string, string>>({});
  const [commentAnonById, setCommentAnonById] = useState<Record<string, boolean>>({});
  const [sendingCommentId, setSendingCommentId] = useState<string | null>(null);
  const [busyReactionId, setBusyReactionId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{ urls: string[]; index: number } | null>(null);
  const { anonNickname } = useAnonymousNickname(user);
  const [anonModalState, setAnonModalState] = useState<{
    open: boolean;
    isFirstTime: boolean;
    onSavedCallback?: (nickname: string) => void;
  } | null>(null);
  const [showSqlModal, setShowSqlModal] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const photoInputRef = useRef<HTMLInputElement>(null);
  const cardRefs = useRef<Record<string, HTMLElement | null>>({});
  const photosRef = useRef<StagedPhoto[]>([]);
  const dragCounterRef = useRef(0);
  photosRef.current = photos;

  useEffect(() => {
    return () => {
      for (const p of photosRef.current) {
        URL.revokeObjectURL(p.previewUrl);
      }
    };
  }, []);

  useEffect(() => {
    if (!selectedConfessionId) return;
    const el = cardRefs.current[selectedConfessionId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [selectedConfessionId, items.length]);

  // Chronological numbering guarantee: #1 is always the very first confession posted, up to current #N
  const numberedItems = useMemo(() => {
    const chronological = [...items].sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
    );
    return chronological.map((item, idx) => ({
      ...item,
      displayNumber: item.confession_number > 0 ? item.confession_number : idx + 1,
    }));
  }, [items]);

  const nextConfessionNumber = useMemo(() => {
    if (numberedItems.length === 0) return 1;
    return numberedItems.reduce((max, item) => Math.max(max, item.displayNumber), 0) + 1;
  }, [numberedItems]);

  const reactionsByConfession = useMemo(() => {
    const map: Record<string, ConfessionReactionRecord[]> = {};
    for (const r of reactions) {
      if (!map[r.confession_id]) map[r.confession_id] = [];
      map[r.confession_id].push(r);
    }
    return map;
  }, [reactions]);

  const commentsByConfession = useMemo(() => {
    const map: Record<string, ConfessionCommentRecord[]> = {};
    for (const c of comments) {
      if (!map[c.confession_id]) map[c.confession_id] = [];
      map[c.confession_id].push(c);
    }
    return map;
  }, [comments]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = numberedItems.filter((item) => {
      if (filterMode === 'mine' && item.user_id !== user.id) return false;
      if (filterMode !== 'all' && filterMode !== 'mine' && item.category !== filterMode) {
        return false;
      }
      if (!q) return true;
      const posterTitle = `confession #${item.displayNumber}`;
      return (
        posterTitle.includes(q) ||
        `#${item.displayNumber}`.includes(q) ||
        item.content.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });

    if (sortMode === 'oldest') {
      return filtered.sort((a, b) => a.displayNumber - b.displayNumber);
    }
    if (sortMode === 'top') {
      return filtered.sort((a, b) => {
        const ra = (reactionsByConfession[a.id] ?? []).length;
        const rb = (reactionsByConfession[b.id] ?? []).length;
        if (rb !== ra) return rb - ra;
        return b.displayNumber - a.displayNumber;
      });
    }
    return filtered.sort((a, b) => b.displayNumber - a.displayNumber);
  }, [numberedItems, filterMode, sortMode, searchQuery, user.id, reactionsByConfession]);

  const myConfessionsCount = useMemo(
    () => items.filter((i) => i.user_id === user.id).length,
    [items, user.id],
  );

  function handleAddPhotos(fileList: FileList | null) {
    if (!fileList) return;
    setFormError(null);
    const available = MAX_FEED_MEDIA_COUNT - photos.length;
    if (available <= 0) {
      setFormError(`You can attach up to ${MAX_FEED_MEDIA_COUNT} images.`);
      return;
    }
    const next: StagedPhoto[] = [];
    for (const file of Array.from(fileList)) {
      if (next.length >= available) break;
      const check = validateFeedFile(file);
      if ('error' in check) {
        setFormError(check.error);
        continue;
      }
      if (check.type !== 'image') {
        setFormError('Confessions support image attachments only.');
        continue;
      }
      next.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl: URL.createObjectURL(file),
      });
    }
    if (next.length > 0) {
      setPhotos((prev) => [...prev, ...next]);
    }
  }

  function handleRemovePhoto(id: string) {
    setPhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  }

  function handleDragEnter(e: React.DragEvent<HTMLFormElement>) {
    if (e.dataTransfer?.types?.includes('Files')) {
      e.preventDefault();
      dragCounterRef.current += 1;
      setIsDragging(true);
    }
  }

  function handleDragOver(e: React.DragEvent<HTMLFormElement>) {
    if (e.dataTransfer?.types?.includes('Files')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      if (!isDragging) setIsDragging(true);
    }
  }

  function handleDragLeave(e: React.DragEvent<HTMLFormElement>) {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) setIsDragging(false);
  }

  function handleDrop(e: React.DragEvent<HTMLFormElement>) {
    e.preventDefault();
    dragCounterRef.current = 0;
    setIsDragging(false);
    handleAddPhotos(e.dataTransfer?.files ?? null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    if (!isOwner && readOnlyMode?.enabled) {
      setFormError(readOnlyMode.message || 'Community is currently in read-only mode.');
      return;
    }
    if (!content.trim() && photos.length === 0) {
      setFormError('Write a thought, story, experience, or confession first.');
      return;
    }
    if (!isOwner && content.trim() && blockedWords.length > 0) {
      const blockedMatch = findBlockedWordMatch(content, blockedWords);
      if (blockedMatch) {
        setFormError(`Confession blocked by keyword filter ("${blockedMatch}").`);
        return;
      }
    }

    setIsSubmitting(true);
    setFormError(null);

    try {
      const uploadedMedia =
        photos.length > 0
          ? await uploadFeedMediaFiles(
              user.id,
              photos.map((p) => p.file),
            )
          : [];

      const { item, cloudReady: isCloud } = await createConfession({
        userId: user.id,
        category,
        content,
        media: uploadedMedia,
        expectedNextNumber: nextConfessionNumber,
      });

      for (const p of photos) URL.revokeObjectURL(p.previewUrl);
      setPhotos([]);
      setContent('');
      onCreated(item, isCloud);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to post confession.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleReact(
    confessionId: string,
    reaction: ConfessionReactionType,
    existing: ConfessionReactionRecord | null,
  ) {
    if (busyReactionId === confessionId) return;
    setBusyReactionId(confessionId);
    try {
      await toggleConfessionReaction({
        confessionId,
        userId: user.id,
        reaction,
        existing,
      });
      onReactionsChanged();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not update reaction.');
    } finally {
      setBusyReactionId(null);
    }
  }

  async function handleSubmitComment(confessionId: string, overrideAnonName?: string) {
    const body = (commentDraftById[confessionId] ?? '').trim();
    if (!body || sendingCommentId === confessionId) return;
    if (!isOwner && readOnlyMode?.enabled) {
      setFormError(readOnlyMode.message || 'Community is currently in read-only mode.');
      return;
    }
    if (!isOwner && blockedWords.length > 0) {
      const blockedMatch = findBlockedWordMatch(body, blockedWords);
      if (blockedMatch) {
        setFormError(`Comment blocked by keyword filter ("${blockedMatch}").`);
        return;
      }
    }
    const isAnon = commentAnonById[confessionId] ?? true;
    if (isAnon && !hasConfiguredAnonNickname(user.id, user) && !overrideAnonName) {
      setAnonModalState({
        open: true,
        isFirstTime: true,
        onSavedCallback: (savedNick) => {
          void handleSubmitComment(confessionId, savedNick);
        },
      });
      return;
    }
    setSendingCommentId(confessionId);
    try {
      const anonAuthor =
        overrideAnonName || getStoredAnonNickname(user.id, user) || anonNickname || 'Anonymous';
      const created = await createConfessionComment({
        confessionId,
        userId: user.id,
        authorName: isAnon ? anonAuthor : displayName,
        isAnonymous: isAnon,
        body,
      });
      setCommentDraftById((prev) => ({ ...prev, [confessionId]: '' }));
      setOpenCommentsById((prev) => ({ ...prev, [confessionId]: true }));
      onCommentCreated(created);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to post comment.');
    } finally {
      setSendingCommentId(null);
    }
  }

  async function handleDeleteComment(commentId: string) {
    try {
      await deleteConfessionComment(commentId, user.id, isOwner);
      onCommentDeleted(commentId);
    } catch {
      // Ignore transient error
    }
  }

  async function handleConfirmDelete(id: string) {
    if (deletingId) return;
    setDeletingId(id);
    try {
      await deleteConfession(id, user.id, isOwner);
      setConfirmDeleteId(null);
      onDeleted(id);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to delete confession.');
    } finally {
      setDeletingId(null);
    }
  }

  async function handleCopySql() {
    try {
      await navigator.clipboard.writeText(FEATURES_SETUP_SQL);
      setCopiedSql(true);
      window.setTimeout(() => setCopiedSql(false), 2000);
    } catch {
      setCopiedSql(false);
    }
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden bg-transparent">
      {/* Left Sidebar */}
      <aside className="w-full lg:w-64 xl:w-72 lg:shrink-0 glass-bar lg:bg-white/55 dark:lg:bg-zinc-950/45 border-b lg:border-b-0 lg:border-r border-black/[0.06] dark:border-white/[0.08] p-3.5 sm:p-5 space-y-3 sm:space-y-4 lg:overflow-y-auto">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#1C1014] dark:text-white">Confessions</h1>
            <p className="text-xs sm:text-sm text-[#6B5058] dark:text-zinc-200 mt-0.5">
              Anonymous wall · Confession #1 to #{Math.max(1, nextConfessionNumber - 1)}
            </p>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            aria-label="Refresh confessions"
            className="w-11 h-11 lg:w-10 lg:h-10 rounded-full glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 text-[#4C0519] dark:text-white inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-60 shrink-0"
          >
            <RefreshCw
              className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-[#881337] dark:text-rose-300' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>

        {/* Sort Switch */}
        <div className="grid grid-cols-3 gap-1 p-1 glass-subtle rounded-xl" role="group" aria-label="Sort confessions">
          {(
            [
              { id: 'newest', label: 'Newest' },
              { id: 'oldest', label: 'From #1' },
              { id: 'top', label: 'Top' },
            ] as const
          ).map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSortMode(s.id)}
              className={`py-2 px-2 min-h-[38px] text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                sortMode === s.id
                  ? 'bg-white/90 dark:bg-zinc-900/85 text-[#881337] dark:text-rose-300 shadow-xs'
                  : 'text-[#5C434B] dark:text-zinc-200 hover:text-[#1C1014] dark:hover:text-white'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {/* Topic Filters */}
        <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.08] space-y-1.5">
          <p className="hidden lg:block px-1 text-xs font-bold uppercase tracking-wide text-[#6B5058] dark:text-zinc-200">
            Topics
          </p>
          <div className="flex lg:flex-col items-center lg:items-stretch gap-1.5 lg:gap-1 overflow-x-auto scrollbar-none pb-1 lg:pb-0">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`px-3 py-2 min-h-[38px] text-xs lg:text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 flex items-center justify-between gap-2 cursor-pointer ${
                filterMode === 'all'
                  ? 'bg-[#4C0519] text-white shadow-xs'
                  : 'glass-subtle lg:bg-transparent lg:border-transparent lg:shadow-none text-[#2D141B] dark:text-zinc-100 hover:bg-white/60 dark:hover:bg-white/[0.06]'
              }`}
            >
              <span>All Confessions</span>
              <span className="font-mono text-xs tabular-nums opacity-80">{items.length}</span>
            </button>

            <button
              type="button"
              onClick={() => setFilterMode('mine')}
              className={`px-3 py-2 min-h-[38px] text-xs lg:text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 flex items-center justify-between gap-2 cursor-pointer ${
                filterMode === 'mine'
                  ? 'bg-[#4C0519] text-white shadow-xs'
                  : 'glass-subtle lg:bg-transparent lg:border-transparent lg:shadow-none text-[#2D141B] dark:text-zinc-100 hover:bg-white/60 dark:hover:bg-white/[0.06]'
              }`}
            >
              <span>My Confessions</span>
              <span className="font-mono text-xs tabular-nums opacity-80">{myConfessionsCount}</span>
            </button>

            {CONFESSION_CATEGORIES.map((cat) => {
              const active = filterMode === cat;
              const count = items.filter((i) => i.category === cat).length;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFilterMode(cat)}
                  className={`px-3 py-2 min-h-[38px] text-xs lg:text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 flex items-center justify-between gap-2 cursor-pointer ${
                    active
                      ? 'bg-white/75 dark:bg-zinc-800/80 text-[#881337] dark:text-rose-300 shadow-xs'
                      : 'glass-subtle lg:bg-transparent lg:border-transparent lg:shadow-none text-[#5C434B] dark:text-zinc-100 hover:bg-white/60 dark:hover:bg-white/[0.06] hover:text-[#1C1014] dark:hover:text-white'
                  }`}
                >
                  <span>{cat}</span>
                  {count > 0 && (
                    <span className="hidden lg:inline font-mono text-xs tabular-nums text-[#6B5058] dark:text-zinc-200">
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Privacy Notice + Optional Cloud Sync SQL */}
        <div className="hidden lg:block pt-2 border-t border-black/[0.06] dark:border-white/[0.08] space-y-2.5 text-xs text-[#5C434B] dark:text-zinc-200">
          <div className="flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-[#881337] dark:text-rose-300 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">
              Every confession poster is automatically named{' '}
              <strong className="text-[#1C1014] dark:text-white">Confession #1</strong>,{' '}
              <strong className="text-[#1C1014] dark:text-white">#2</strong>,{' '}
              <strong className="text-[#1C1014] dark:text-white">#3</strong> in order. Real names and avatars are never shown.
            </p>
          </div>

          {isOwner && !cloudReady && (
            <button
              type="button"
              onClick={() => setShowSqlModal(true)}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-semibold text-[#881337] dark:text-rose-200 glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 rounded-xl transition-colors cursor-pointer"
            >
              <Database className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Enable Multi-User Cloud SQL</span>
            </button>
          )}
        </div>
      </aside>

      {/* Right Main Confessions Stream */}
      <div className="lg:flex-1 min-w-0 lg:min-h-0 lg:overflow-y-auto p-3 sm:p-6">
        <div className="w-full max-w-[1440px] mx-auto space-y-5 pb-8">
          {/* Composer Card */}
          <form
            onSubmit={handleSubmit}
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`max-w-3xl mx-auto glass-surface rounded-2xl p-4 sm:p-5 space-y-3.5 transition-colors ${
              isDragging
                ? 'border-[#881337] dark:border-rose-400 bg-[#881337]/[0.06] dark:bg-rose-950/35 ring-2 ring-[#881337]/15 dark:ring-rose-500/25'
                : ''
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-black/[0.06] dark:border-white/[0.08]">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#4C0519] to-[#9F1239] text-white text-xs font-mono font-bold flex items-center justify-center shrink-0">
                  #{nextConfessionNumber}
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-[15px] font-bold text-[#1C1014] dark:text-white truncate">
                    Confession #{nextConfessionNumber}
                  </h2>
                  <p className="text-xs text-[#6B5058] dark:text-zinc-200 truncate">
                    Your identity stays completely anonymous
                  </p>
                </div>
              </div>

              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ConfessionCategory)}
                aria-label="Confession topic"
                disabled={isSubmitting}
                className="px-3 py-2 min-h-[38px] text-xs sm:text-sm font-semibold glass-input rounded-xl text-[#4C0519] dark:text-white focus:outline-none focus:border-[#881337] dark:focus:border-rose-400 cursor-pointer shrink-0"
              >
                {CONFESSION_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={3}
              placeholder={`Share a thought, story, experience, or confession as Confession #${nextConfessionNumber}...`}
              aria-label="Write your confession"
              disabled={isSubmitting}
              className="w-full resize-none text-[15px] sm:text-base leading-relaxed text-[#1C1014] dark:text-white placeholder:text-[#8E737B] dark:placeholder:text-zinc-300 bg-transparent border-0 focus:outline-none p-0"
            />

            <div
              className={`rounded-xl border border-dashed px-3 py-2 flex items-center justify-center gap-2 text-xs font-medium transition-colors ${
                isDragging
                  ? 'border-[#881337] dark:border-rose-400 bg-[#881337]/10 dark:bg-rose-950/40 text-[#881337] dark:text-rose-200'
                  : 'border-black/[0.1] dark:border-white/[0.12] glass-subtle text-[#6B5058] dark:text-zinc-200'
              }`}
            >
              <UploadCloud className="w-4 h-4 text-[#881337] dark:text-rose-300 shrink-0" aria-hidden="true" />
              <span>
                {isDragging ? 'Release photo to attach' : 'Drag & drop photos here, or click Add Photo'}
              </span>
            </div>

            {photos.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {photos.map((photo) => (
                  <div
                    key={photo.id}
                    className="relative aspect-[4/3] rounded-xl overflow-hidden border border-black/10 dark:border-white/10 bg-black/[0.04] dark:bg-white/[0.04]"
                  >
                    <img
                      src={photo.previewUrl}
                      alt="Staged confession attachment"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemovePhoto(photo.id)}
                      aria-label="Remove photo"
                      className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-zinc-950/75 text-white flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {formError && (
              <p
                role="alert"
                className="text-xs sm:text-sm text-red-700 dark:text-red-200 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2"
              >
                {formError}
              </p>
            )}

            <div className="pt-2.5 border-t border-black/[0.06] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    handleAddPhotos(e.target.files);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  disabled={isSubmitting || photos.length >= MAX_FEED_MEDIA_COUNT}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs sm:text-sm font-medium text-[#5C434B] dark:text-zinc-100 hover:text-[#4C0519] dark:hover:text-white glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                >
                  <ImagePlus className="w-4 h-4 text-[#881337] dark:text-rose-300" aria-hidden="true" />
                  <span>Add Photo</span>
                </button>
                <span className="text-xs font-mono text-[#7A6169] dark:text-zinc-200 tabular-nums">
                  {content.length.toLocaleString()} {content.length === 1 ? 'char' : 'chars'}
                </span>
              </div>

              <button
                type="submit"
                disabled={isSubmitting || (!content.trim() && photos.length === 0)}
                className="inline-flex items-center gap-2 px-4 py-2 min-h-[42px] text-sm font-semibold text-white bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 rounded-xl transition-all cursor-pointer disabled:opacity-50 shadow-xs"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Posting...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" aria-hidden="true" />
                    <span>Post Confession #{nextConfessionNumber}</span>
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Confessions Feed List */}
          {isLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-44 glass-surface rounded-2xl"
                />
              ))}
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="glass-surface rounded-2xl px-6 py-14 text-center">
              <div className="w-12 h-12 rounded-full bg-[#FFF1F2]/80 dark:bg-rose-950/60 border border-[#FECDD3]/80 dark:border-rose-900 flex items-center justify-center mx-auto mb-4">
                <EyeOff className="w-6 h-6 text-[#881337] dark:text-rose-300" aria-hidden="true" />
              </div>
              <h2 className="text-xl font-bold text-[#1C1014] dark:text-white mb-1.5">
                {items.length === 0 ? 'No confessions yet' : 'No matching confessions'}
              </h2>
              <p className="text-sm sm:text-base text-[#5C434B] dark:text-zinc-200">
                {items.length === 0
                  ? 'Be the first to share a story or thought — your post will be Confession #1.'
                  : 'Try switching topics or clearing your search.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              <AnimatePresence initial={false}>
                {filteredItems.map((item) => {
                const isOwn = item.user_id === user.id;
                const itemReactions = reactionsByConfession[item.id] ?? [];
                const myReaction = itemReactions.find((r) => r.user_id === user.id) ?? null;
                const itemComments = commentsByConfession[item.id] ?? [];
                const isCommentsOpen = openCommentsById[item.id] ?? false;
                const isSaved = savedSourceIds.has(`confession:${item.id}`);
                const posterName = `Confession #${item.displayNumber}`;

                return (
                  <motion.article
                    key={item.id}
                    ref={(el) => {
                      cardRefs.current[item.id] = el;
                    }}
                    layout="position"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.98 }}
                    transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                    className={`glass-surface rounded-2xl p-4 sm:p-5 h-full flex flex-col justify-between gap-3.5 ${
                      selectedConfessionId === item.id
                        ? 'ring-2 ring-[#881337]/30 dark:ring-rose-500/35'
                        : ''
                    }`}
                  >
                    <div className="space-y-3 flex-1 min-w-0">
                      {/* Header */}
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <div className="relative shrink-0">
                              <AnonymousPixelAvatar
                                seedId={item.user_id || item.id}
                                alt={posterName}
                                className="w-10 h-10 rounded-full border border-[#F6DF8D]/40 bg-[#1A102B]"
                              />
                              <span className="absolute -bottom-1 -right-1 px-1.5 py-0.5 rounded-full bg-[#2D141B] border border-[#F6DF8D]/40 text-[#F6DF8D] text-[10px] font-mono font-bold leading-none">
                                #{item.displayNumber}
                              </span>
                            </div>
                            <div className="min-w-0 flex-1">
                              <h3 className="text-[15px] font-bold text-[#1C1014] dark:text-white whitespace-nowrap truncate leading-snug">
                                {posterName}
                              </h3>
                              <div className="flex items-center gap-1.5 text-xs text-[#6B5058] dark:text-zinc-300 min-w-0 mt-0.5">
                                <span className="font-semibold text-[#881337] dark:text-rose-300 shrink-0">
                                  {item.category}
                                </span>
                                <span aria-hidden="true" className="shrink-0">·</span>
                                <span className="truncate" title={formatDateTime(item.created_at)}>
                                  {formatDateTime(item.created_at)}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                onToggleSave({
                                  item_type: 'confession',
                                  source_id: item.id,
                                  title: posterName,
                                  excerpt: item.content,
                                  author_label: `${posterName} · ${item.category}`,
                                  thumbnail_url: item.media[0]?.url ?? '',
                                })
                              }
                              aria-label={isSaved ? 'Remove from Saved Posts' : 'Save confession'}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[32px] text-xs font-semibold rounded-xl transition-colors cursor-pointer whitespace-nowrap ${
                                isSaved
                                  ? 'bg-[#4C0519] border border-[#4C0519] text-white'
                                  : 'glass-subtle text-[#5C434B] dark:text-zinc-100 hover:text-[#4C0519] dark:hover:text-white'
                              }`}
                            >
                              <Bookmark
                                className={`w-3.5 h-3.5 shrink-0 ${isSaved ? 'fill-white' : ''}`}
                                aria-hidden="true"
                              />
                              <span>{isSaved ? 'Saved' : 'Save'}</span>
                            </button>

                            {(isOwn || isOwner) && (
                              confirmDeleteId === item.id ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => void handleConfirmDelete(item.id)}
                                    disabled={deletingId === item.id}
                                    className="px-2 py-1 min-h-[32px] text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-2 py-1 min-h-[32px] text-xs text-[#5C434B] dark:text-zinc-200 glass-subtle rounded-lg cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(item.id)}
                                  aria-label="Delete confession"
                                  className="min-h-[32px] min-w-[32px] flex items-center justify-center text-[#7A6169] dark:text-zinc-300 hover:text-red-700 dark:hover:text-red-400 rounded-lg cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                                </button>
                              )
                            )}
                          </div>
                        </div>

                        {(isOwner || isOwn) && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {isOwner && (
                              <button
                                type="button"
                                onClick={() => onOpenProfile?.(item.user_id)}
                                className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-[11px] font-mono font-semibold text-amber-950 hover:bg-amber-200 cursor-pointer whitespace-nowrap truncate max-w-full"
                                title="Admin view: real confession poster"
                              >
                                Admin: {membersMap?.[item.user_id]?.display_name || `User ${item.user_id.slice(0, 8)}`}
                              </button>
                            )}
                            {isOwn && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#881337]/10 dark:bg-rose-500/15 text-[11px] font-semibold text-[#881337] dark:text-rose-300 whitespace-nowrap">
                                Your confession
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Confession Body */}
                      {item.content && (
                        <ExpandableText
                          text={item.content}
                          maxChars={125}
                          maxLines={3}
                          scrollMaxHeightClass="max-h-36"
                          className="text-sm sm:text-[15px] leading-[1.6] text-[#1C1014] dark:text-white"
                        />
                      )}

                      {/* Images (max 4 shown with +N overlay, tap to view all) */}
                      {item.media.length > 0 && (() => {
                        const visibleMedia = item.media.slice(0, 4);
                        const extraCount = Math.max(0, item.media.length - 4);
                        return (
                          <div
                            className={`grid gap-2 ${
                              visibleMedia.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
                            }`}
                          >
                            {visibleMedia.map((m, idx) => {
                              const showMore = idx === 3 && extraCount > 0;
                              return (
                                <button
                                  key={`${item.id}-media-${idx}`}
                                  type="button"
                                  onClick={() =>
                                    setLightbox({
                                      urls: item.media.map((mediaItem) => mediaItem.url),
                                      index: idx,
                                    })
                                  }
                                  className={`relative overflow-hidden rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.04] dark:bg-white/[0.04] cursor-zoom-in ${
                                    visibleMedia.length === 1
                                      ? 'max-h-[260px] w-full'
                                      : visibleMedia.length === 3 && idx === 0
                                        ? 'col-span-2 aspect-[16/9]'
                                        : 'aspect-[4/3]'
                                  }`}
                                >
                                  <img
                                    src={m.url}
                                    alt={`${posterName} attachment`}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                  {showMore && (
                                    <div className="absolute inset-0 bg-black/55 backdrop-blur-[1px] flex flex-col items-center justify-center text-white">
                                      <span className="text-2xl font-bold">+{extraCount}</span>
                                      <span className="text-[13px] font-medium text-white/90">
                                        Tap to view all
                                      </span>
                                    </div>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </div>

                    {/* Reactions & Comments Footer */}
                    <div className="mt-auto pt-3 border-t border-black/[0.06] dark:border-white/[0.08] space-y-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {CONFESSION_REACTION_OPTIONS.map((opt) => {
                          const count = itemReactions.filter((r) => r.reaction === opt.id).length;
                          const isMine = myReaction?.reaction === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={busyReactionId === item.id}
                              onClick={() => void handleReact(item.id, opt.id, myReaction)}
                              className={`inline-flex items-center gap-1 px-2 py-1 min-h-[32px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                                isMine
                                  ? 'bg-[#881337] border border-[#881337] text-white'
                                  : 'glass-subtle text-[#5C434B] dark:text-zinc-100 hover:border-[#881337]/40 dark:hover:border-rose-400'
                              }`}
                            >
                              <span>{opt.symbol}</span>
                              <span>{opt.label}</span>
                              {count > 0 && (
                                <span className="font-mono tabular-nums opacity-90">{count}</span>
                              )}
                            </button>
                          );
                        })}

                        <button
                          type="button"
                          onClick={() =>
                            setOpenCommentsById((prev) => ({
                              ...prev,
                              [item.id]: !isCommentsOpen,
                            }))
                          }
                          className="ml-auto inline-flex items-center gap-1.5 px-2.5 py-1 min-h-[32px] text-xs font-semibold text-[#5C434B] dark:text-zinc-100 hover:text-[#4C0519] dark:hover:text-white glass-subtle rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>
                            {itemComments.length > 0
                              ? `Replies (${itemComments.length})`
                              : 'Reply'}
                          </span>
                        </button>
                      </div>

                      {isCommentsOpen && (
                        <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.08] space-y-2.5">
                          {itemComments.map((c) => {
                            const isOwnReply = c.user_id === user.id;
                            const rawReplyLabel = c.author_label?.trim() || '';
                            const replyAuthorName = c.is_anonymous
                              ? isOwnReply && anonNickname
                                ? anonNickname
                                : rawReplyLabel &&
                                    rawReplyLabel !== 'Anonymous' &&
                                    rawReplyLabel !== 'Anonymous Student'
                                  ? rawReplyLabel
                                  : 'Anonymous'
                              : isOwnReply
                                ? displayName
                                : membersMap?.[c.user_id]?.display_name?.trim() ||
                                  c.author_label ||
                                  'Student';
                            return (
                            <div
                              key={c.id}
                              className="flex items-start justify-between gap-2 px-3 py-2 rounded-xl glass-subtle"
                            >
                              <div className="min-w-0 flex-1 flex items-start gap-2">
                                {c.is_anonymous && (
                                  <AnonymousPixelAvatar
                                    seedId={c.user_id || c.id}
                                    alt={replyAuthorName}
                                    className="w-7 h-7 rounded-full border border-[#F6DF8D]/35 bg-[#1A102B] mt-0.5"
                                  />
                                )}
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center flex-wrap gap-1.5 text-[13px]">
                                  <span className="font-semibold text-[#1C1014] dark:text-white">
                                    {replyAuthorName}
                                  </span>
                                  {c.is_anonymous && isOwner && (
                                    <button
                                      type="button"
                                      onClick={() => onOpenProfile?.(c.user_id)}
                                      className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-[11px] font-mono font-semibold text-amber-950 hover:bg-amber-200 cursor-pointer"
                                      title="Admin view: real anonymous reply author"
                                    >
                                      Admin: {membersMap?.[c.user_id]?.display_name || `User ${c.user_id.slice(0, 8)}`}
                                    </button>
                                  )}
                                  <span className="text-[#7A6169] dark:text-zinc-300">·</span>
                                  <span className="text-[#7A6169] dark:text-zinc-200">
                                    {formatDateTime(c.created_at)}
                                  </span>
                                </div>
                                <ExpandableText
                                  text={c.body}
                                  maxChars={220}
                                  maxLines={4}
                                  className="mt-0.5 text-[15px] leading-[1.42] text-[#2D141B] dark:text-zinc-100"
                                />
                              </div>
                              </div>
                              {(c.user_id === user.id || isOwner) && (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteComment(c.id)}
                                  aria-label="Delete reply"
                                  className="p-1 text-[#7A6169] dark:text-zinc-300 hover:text-red-700 dark:hover:text-red-400 cursor-pointer shrink-0"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          );
                          })}

                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={commentDraftById[item.id] ?? ''}
                              onChange={(e) =>
                                setCommentDraftById((prev) => ({
                                  ...prev,
                                  [item.id]: e.target.value,
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.shiftKey) {
                                  e.preventDefault();
                                  void handleSubmitComment(item.id);
                                }
                              }}
                              placeholder="Write an encouraging reply..."
                              aria-label="Write a reply"
                              className="flex-1 min-w-0 px-3.5 py-2 min-h-[40px] text-[15px] glass-input focus:border-[#881337] dark:focus:border-rose-400 focus:outline-none rounded-full text-[#1C1014] dark:text-white placeholder:text-[#7A6169] dark:placeholder:text-zinc-300"
                            />
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  setCommentAnonById((prev) => ({
                                    ...prev,
                                    [item.id]: !(prev[item.id] ?? true),
                                  }))
                                }
                                className={`px-2.5 py-1.5 min-h-[38px] text-[13px] font-medium rounded-xl cursor-pointer ${
                                  (commentAnonById[item.id] ?? true)
                                    ? 'bg-[#4C0519] border border-[#4C0519] text-white'
                                    : 'glass-subtle text-[#5C434B] dark:text-zinc-100'
                                }`}
                              >
                                {(commentAnonById[item.id] ?? true) ? 'Anon' : 'Named'}
                              </button>
                              <button
                                type="button"
                                disabled={
                                  sendingCommentId === item.id ||
                                  !(commentDraftById[item.id] ?? '').trim()
                                }
                                onClick={() => void handleSubmitComment(item.id)}
                                className="px-3.5 py-1.5 min-h-[38px] text-[13px] font-semibold text-white bg-[#881337] hover:bg-[#4C0519] rounded-lg cursor-pointer disabled:opacity-50"
                              >
                                Send
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </motion.article>
                );
              })}
              </AnimatePresence>
            </div>
          )}

          <AdSenseUnit
            adClient="ca-pub-3254626386978617"
            adSlot="9739135393"
          />
        </div>
      </div>

      {/* Lightbox */}
      <AnimatePresence>
        {lightbox && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setLightbox(null)}
            className="fixed inset-0 z-50 bg-zinc-950/90 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Confession photo viewer"
          >
            <button
              type="button"
              onClick={() => setLightbox(null)}
              aria-label="Close photo"
              className="absolute top-4 right-4 w-11 h-11 rounded-full bg-zinc-900/80 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>

            {lightbox.urls.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setLightbox((prev) =>
                      prev
                        ? {
                            ...prev,
                            index: (prev.index - 1 + prev.urls.length) % prev.urls.length,
                          }
                        : null,
                    );
                  }}
                  aria-label="Previous photo"
                  className="absolute left-3 sm:left-6 w-11 h-11 rounded-full bg-zinc-900/80 hover:bg-zinc-800 text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setLightbox((prev) =>
                      prev ? { ...prev, index: (prev.index + 1) % prev.urls.length } : null,
                    );
                  }}
                  aria-label="Next photo"
                  className="absolute right-3 sm:right-6 w-11 h-11 rounded-full bg-zinc-900/80 hover:bg-zinc-800 text-white flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" aria-hidden="true" />
                </button>
              </>
            )}

            <div
              onClick={(e) => e.stopPropagation()}
              className="max-w-4xl flex flex-col items-center gap-3"
            >
              <img
                src={lightbox.urls[lightbox.index]}
                alt="Confession attachment"
                referrerPolicy="no-referrer"
                className="max-w-full max-h-[80vh] object-contain rounded-xl"
              />
              {lightbox.urls.length > 1 && (
                <div className="text-xs font-mono text-zinc-300 tabular-nums">
                  {lightbox.index + 1} / {lightbox.urls.length}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Non-Blocking Cloud Sync SQL Modal */}
      <AnimatePresence>
        {isOwner && showSqlModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowSqlModal(false)}
            className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Supabase Cloud Sync SQL"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="max-w-xl w-full glass-modal rounded-3xl p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-[#1C1014] dark:text-white">
                    Sync Confessions, Polls &amp; Saved Posts in Supabase
                  </h2>
                  <p className="text-xs sm:text-sm text-[#5C434B] dark:text-zinc-200 mt-1">
                    Run this SQL once in Supabase SQL Editor to enable real-time multi-user persistence across devices.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSqlModal(false)}
                  aria-label="Close modal"
                  className="p-2 text-[#5C434B] dark:text-zinc-200 hover:text-[#1C1014] dark:hover:text-white rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="relative">
                <pre className="p-4 bg-[#240912] text-rose-50 text-xs font-mono rounded-xl overflow-x-auto leading-relaxed max-h-64">
                  {FEATURES_SETUP_SQL}
                </pre>
                <button
                  type="button"
                  onClick={() => void handleCopySql()}
                  className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-rose-100 bg-[#4C0519] hover:bg-[#6D102A] rounded-lg cursor-pointer"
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

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowSqlModal(false);
                    onRefresh();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] text-sm font-semibold text-white bg-[#881337] hover:bg-[#4C0519] rounded-xl cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" aria-hidden="true" />
                  <span>I ran the SQL — Sync Now</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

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
