import type { User } from '@supabase/supabase-js';
import {
  AlertCircle,
  Bookmark,
  Check,
  CheckCircle2,
  Copy,
  ImagePlus,
  Loader2,
  MapPin,
  PackageSearch,
  Phone,
  RefreshCw,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { isOwnerEmail } from '../lib/identity';
import {
  COMMUNITY_SETUP_SQL,
  type CommunitySetupReason,
  createLostFoundItem,
  deleteLostFoundItem,
  updateLostFoundStatus,
} from '../services/communityService';
import { uploadFeedMediaFiles, validateFeedFile } from '../services/feedService';
import { findBlockedWordMatch } from '../services/moderationService';
import type { VerificationMap } from '../services/verificationService';
import type { SaveItemInput } from '../types/features';
import {
  LOST_FOUND_CONTACT_MAX,
  LOST_FOUND_LOCATION_MAX,
  LOST_FOUND_TITLE_MAX,
  type LostFoundFilterMode,
  type LostFoundRecord,
  type LostFoundType,
} from '../types/community';
import { MAX_FEED_MEDIA_COUNT } from '../types/feed';
import { ExpandableText } from './ExpandableText';
import type { ResolvedMemberProfile } from './ProfileView';
import { UserBadges } from './RoleBadge';

interface LostFoundViewProps {
  user: User;
  displayName: string;
  avatarUrl: string | null;
  isOwner: boolean;
  isDeveloper?: boolean;
  isVerified: boolean;
  verificationMap: VerificationMap;
  membersMap?: Record<string, ResolvedMemberProfile>;
  developerUserIds?: string[];
  readOnlyMode?: { enabled: boolean; message: string };
  blockedWords?: string[];
  items: LostFoundRecord[];
  isLoading: boolean;
  isRefreshing: boolean;
  setupReason: CommunitySetupReason | null;
  errorBanner: string | null;
  filterMode: LostFoundFilterMode;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onFilterChange: (mode: LostFoundFilterMode) => void;
  onRefresh: () => void;
  onRetrySetup: () => void;
  onItemCreated: (item: LostFoundRecord) => void;
  onItemDeleted: (id: string) => void;
  onStatusChanged: (id: string, nextStatus: 'active' | 'resolved') => void;
  onServiceError: (err: unknown) => void;
  savedSourceIds?: Set<string>;
  onToggleSave?: (input: SaveItemInput) => void;
}

interface StagedPhoto {
  id: string;
  file: File;
  previewUrl: string;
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

export function LostFoundView({
  user,
  displayName,
  avatarUrl,
  isOwner,
  isDeveloper = false,
  isVerified,
  verificationMap,
  membersMap,
  developerUserIds = [],
  readOnlyMode,
  blockedWords = [],
  items,
  isLoading,
  isRefreshing,
  setupReason,
  errorBanner,
  filterMode,
  searchQuery,
  onSearchChange,
  onFilterChange,
  onRefresh,
  onRetrySetup,
  onItemCreated,
  onItemDeleted,
  onStatusChanged,
  onServiceError,
  savedSourceIds,
  onToggleSave,
}: LostFoundViewProps) {
  const [reportType, setReportType] = useState<LostFoundType>('lost');
  const [title, setTitle] = useState('');
  const [location, setLocation] = useState('');
  const [itemDate, setItemDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [contactInfo, setContactInfo] = useState('');
  const [description, setDescription] = useState('');
  const [photos, setPhotos] = useState<StagedPhoto[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const photoInputRef = useRef<HTMLInputElement>(null);
  const photosRef = useRef<StagedPhoto[]>([]);
  photosRef.current = photos;

  useEffect(() => {
    return () => {
      for (const p of photosRef.current) {
        URL.revokeObjectURL(p.previewUrl);
      }
    };
  }, []);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (filterMode === 'lost' && item.report_type !== 'lost') return false;
      if (filterMode === 'found' && item.report_type !== 'found') return false;
      if (filterMode === 'resolved' && item.status !== 'resolved') return false;
      if (filterMode === 'mine' && item.user_id !== user.id) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.location.toLowerCase().includes(q) ||
        item.author_name.toLowerCase().includes(q)
      );
    });
  }, [items, filterMode, searchQuery, user.id]);

  const lostCount = useMemo(
    () => items.filter((i) => i.report_type === 'lost').length,
    [items],
  );
  const foundCount = useMemo(
    () => items.filter((i) => i.report_type === 'found').length,
    [items],
  );
  const resolvedCount = useMemo(
    () => items.filter((i) => i.status === 'resolved').length,
    [items],
  );

  function handleAddPhotos(fileList: FileList | null) {
    if (!fileList) return;
    setFormError(null);
    const slots = MAX_FEED_MEDIA_COUNT - photos.length;
    if (slots <= 0) {
      setFormError(`Up to ${MAX_FEED_MEDIA_COUNT} photos allowed.`);
      return;
    }

    const next: StagedPhoto[] = [];
    for (const file of Array.from(fileList).slice(0, slots)) {
      const check = validateFeedFile(file);
      if ('error' in check) {
        setFormError(check.error);
        continue;
      }
      if (check.type !== 'image') {
        setFormError(`"${file.name}" is not an image file.`);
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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    if (!isOwner && readOnlyMode?.enabled) {
      setFormError(readOnlyMode.message || 'Community is currently in read-only mode.');
      return;
    }
    if (!title.trim()) {
      setFormError('Please enter the item name.');
      return;
    }
    if (!isOwner && blockedWords.length > 0) {
      const blockedMatch = findBlockedWordMatch(
        [title, description, location, contactInfo].join(' '),
        blockedWords,
      );
      if (blockedMatch) {
        setFormError(`Report blocked by keyword filter ("${blockedMatch}").`);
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

      const created = await createLostFoundItem({
        userId: user.id,
        authorName: displayName,
        authorAvatar: avatarUrl ?? '',
        reportType,
        title,
        description,
        location,
        contactInfo: isOwnerEmail(contactInfo) ? '' : contactInfo,
        itemDate,
        media: uploadedMedia,
      });

      for (const p of photos) {
        URL.revokeObjectURL(p.previewUrl);
      }
      setPhotos([]);
      setTitle('');
      setLocation('');
      setDescription('');
      onItemCreated(created);
    } catch (error) {
      if (error instanceof Error && error.name === 'CommunitySetupError') {
        onServiceError(error);
      } else {
        setFormError(error instanceof Error ? error.message : 'Failed to post report.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleToggleStatus(item: LostFoundRecord) {
    const nextStatus = item.status === 'resolved' ? 'active' : 'resolved';
    onStatusChanged(item.id, nextStatus);
    try {
      await updateLostFoundStatus(item.id, nextStatus);
    } catch (error) {
      onStatusChanged(item.id, item.status);
      onServiceError(error);
    }
  }

  async function handleDelete(item: LostFoundRecord) {
    if (deletingId) return;
    setDeletingId(item.id);
    try {
      await deleteLostFoundItem(item);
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
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: EASE_OUT_EXPO }}
        className="flex-1 overflow-y-auto px-4 sm:px-6 py-8 flex items-center justify-center"
      >
        <div className="max-w-xl w-full bg-[#FCF9FA] dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 rounded-2xl p-5 sm:p-8 space-y-5">
          <div>
            <h2 className="font-serif text-xl sm:text-2xl font-semibold text-zinc-900 dark:text-white mb-1.5">
              Enable Lost &amp; Found &amp; Suggestion Box in Supabase
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-200 leading-relaxed">
              Run this SQL once in your Supabase SQL Editor to create the{' '}
              <code className="font-mono text-xs bg-[#F3E8EB] dark:bg-zinc-800 dark:text-rose-200 px-1.5 py-0.5 rounded">
                lost_found_items
              </code>{' '}
              and{' '}
              <code className="font-mono text-xs bg-[#F3E8EB] dark:bg-zinc-800 dark:text-rose-200 px-1.5 py-0.5 rounded">
                suggestions
              </code>{' '}
              tables:
            </p>
          </div>

          <div className="relative">
            <pre className="p-4 bg-[#240912] text-rose-50 text-xs font-mono rounded-xl overflow-x-auto leading-relaxed max-h-64 sm:max-h-72">
              {COMMUNITY_SETUP_SQL}
            </pre>
            <button
              type="button"
              onClick={handleCopySql}
              className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-rose-100 bg-[#4C0519] hover:bg-[#6D102A] rounded-lg transition-colors cursor-pointer"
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
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden bg-[#F4EAEE] dark:bg-zinc-950">
      {/* Facebook Community Left Sidebar: Search · Filters · Post Report */}
      <aside className="w-full lg:w-80 xl:w-[370px] lg:shrink-0 bg-white dark:bg-zinc-900 border-b lg:border-b-0 lg:border-r border-[#E7D5DA] dark:border-zinc-800 p-4 sm:p-5 space-y-4 lg:overflow-y-auto">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#1C1014] dark:text-white">Lost &amp; Found</h1>
            <p className="text-xs sm:text-sm text-[#6B5058] dark:text-zinc-200 mt-0.5">
              {lostCount} lost · {foundCount} found · {resolvedCount} claimed
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            aria-label="Refresh Lost and Found"
            className="w-10 h-10 rounded-full bg-[#F7EFF2] dark:bg-zinc-800 hover:bg-[#ECDCE1] dark:hover:bg-zinc-700 text-[#4C0519] dark:text-white inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-60 shrink-0"
          >
            <RefreshCw
              className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-[#881337] dark:text-rose-300' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>

        <div className="relative">
          <Search
            className="w-4 h-4 text-[#7A6169] dark:text-zinc-300 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search lost or found items..."
            aria-label="Search lost and found items"
            className="w-full pl-9 pr-4 py-2.5 min-h-[42px] text-sm bg-[#F7EFF2] dark:bg-zinc-800 border border-transparent focus:border-[#881337] dark:focus:border-rose-400 focus:bg-white dark:focus:bg-zinc-800 focus:outline-none rounded-full text-[#1C1014] dark:text-white placeholder:text-[#7A6169] dark:placeholder:text-zinc-300"
          />
        </div>

        <div
          className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-2 gap-1.5"
          role="tablist"
          aria-label="Filter Lost and Found items"
        >
          {(
            [
              { id: 'all', label: `All (${items.length})`, shortLabel: 'All' },
              { id: 'lost', label: `Lost (${lostCount})`, shortLabel: 'Lost' },
              { id: 'found', label: `Found (${foundCount})`, shortLabel: 'Found' },
              { id: 'resolved', label: `Claimed (${resolvedCount})`, shortLabel: 'Done' },
              { id: 'mine', label: 'My Reports', shortLabel: 'Mine' },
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
                className={`px-2.5 py-2 min-h-[40px] text-xs sm:text-sm font-semibold rounded-xl transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#F7EFF2] dark:bg-zinc-800 text-[#881337] dark:text-rose-300'
                    : 'bg-[#FCF9FA] dark:bg-zinc-800/50 text-[#5C434B] dark:text-zinc-100 hover:text-[#1C1014] dark:hover:text-white'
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
          className="pt-3 border-t border-[#F3E8EB] dark:border-zinc-800 space-y-3"
        >
          <div className="flex items-center gap-2">
            <PackageSearch className="w-5 h-5 text-[#881337] dark:text-rose-300" aria-hidden="true" />
            <h2 className="text-base font-bold text-[#1C1014] dark:text-white">Post a Report</h2>
          </div>

              {/* Lost vs Found Toggle */}
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#F3E8EB] dark:bg-zinc-800 rounded-xl">
                {(
                  [
                    { id: 'lost', label: 'I Lost Something' },
                    { id: 'found', label: 'I Found Something' },
                  ] as const
                ).map((option) => {
                  const active = reportType === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setReportType(option.id)}
                      className={`py-2.5 px-3 min-h-[42px] text-xs sm:text-sm font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-gradient-to-r from-[#580B1F] to-[#9F1239] text-white shadow-xs'
                          : 'text-zinc-700 dark:text-zinc-200 hover:text-[#4C0519] dark:hover:text-white'
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2.5">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value.slice(0, LOST_FOUND_TITLE_MAX))}
                  placeholder={
                    reportType === 'lost'
                      ? 'Item lost (e.g., Maroon insulated tumbler)'
                      : 'Item found (e.g., Silver Casio watch)'
                  }
                  aria-label="Item name"
                  disabled={isSubmitting}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm sm:text-[15px] font-medium bg-[#FCF9FA] dark:bg-zinc-800 border border-[#E7D5DA] dark:border-zinc-700 rounded-xl text-zinc-900 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-300 focus:bg-white dark:focus:bg-zinc-800 focus:border-[#881337] dark:focus:border-rose-400 focus:outline-none"
                />
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value.slice(0, LOST_FOUND_LOCATION_MAX))}
                  placeholder="Location (e.g., Main Library 2F)"
                  aria-label="Location"
                  disabled={isSubmitting}
                  className="w-full px-3.5 py-2.5 min-h-[44px] text-sm sm:text-[15px] bg-[#FCF9FA] dark:bg-zinc-800 border border-[#E7D5DA] dark:border-zinc-700 rounded-xl text-zinc-900 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-300 focus:bg-white dark:focus:bg-zinc-800 focus:border-[#881337] dark:focus:border-rose-400 focus:outline-none"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="date"
                    value={itemDate}
                    onChange={(e) => setItemDate(e.target.value)}
                    aria-label="Date lost or found"
                    disabled={isSubmitting}
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm sm:text-[15px] font-mono bg-[#FCF9FA] dark:bg-zinc-800 border border-[#E7D5DA] dark:border-zinc-700 rounded-xl text-zinc-800 dark:text-white focus:bg-white dark:focus:bg-zinc-800 focus:border-[#881337] dark:focus:border-rose-400 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={contactInfo}
                    onChange={(e) => setContactInfo(e.target.value.slice(0, LOST_FOUND_CONTACT_MAX))}
                    placeholder="Contact / pickup spot"
                    aria-label="Contact info"
                    disabled={isSubmitting}
                    className="w-full px-3.5 py-2.5 min-h-[44px] text-sm sm:text-[15px] bg-[#FCF9FA] dark:bg-zinc-800 border border-[#E7D5DA] dark:border-zinc-700 rounded-xl text-zinc-900 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-300 focus:bg-white dark:focus:bg-zinc-800 focus:border-[#881337] dark:focus:border-rose-400 focus:outline-none"
                  />
                </div>
              </div>

              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                placeholder="Distinguishing details, color, stickers, or where to claim..."
                aria-label="Item description"
                disabled={isSubmitting}
                className="w-full px-3.5 py-2.5 text-sm sm:text-[15px] leading-relaxed bg-[#FCF9FA] dark:bg-zinc-800 border border-[#E7D5DA] dark:border-zinc-700 rounded-xl text-zinc-900 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-300 focus:bg-white dark:focus:bg-zinc-800 focus:border-[#881337] dark:focus:border-rose-400 focus:outline-none resize-none"
              />

              {photos.length > 0 && (
                <div className="grid grid-cols-3 gap-2">
                  {photos.map((photo) => (
                    <div
                      key={photo.id}
                      className="relative aspect-square rounded-xl overflow-hidden border border-[#E7D5DA] dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800"
                    >
                      <img
                        src={photo.previewUrl}
                        alt="Uploaded photo preview"
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          URL.revokeObjectURL(photo.previewUrl);
                          setPhotos((prev) => prev.filter((p) => p.id !== photo.id));
                        }}
                        aria-label="Remove photo"
                        className="absolute top-1 right-1 w-7 h-7 rounded-full bg-zinc-950/75 text-white flex items-center justify-center cursor-pointer"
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

              <div className="pt-2 border-t border-[#F3E8EB] dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2.5">
                <div>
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
                    className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[42px] text-xs sm:text-sm font-medium text-zinc-700 dark:text-zinc-100 hover:text-[#4C0519] dark:hover:text-white bg-[#F8F1F3] dark:bg-zinc-800 hover:bg-[#F3E8EB] dark:hover:bg-zinc-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <ImagePlus className="w-4 h-4 text-[#881337] dark:text-rose-300" aria-hidden="true" />
                    <span>Add photo</span>
                  </button>
                </div>

                <motion.button
                  type="submit"
                  disabled={isSubmitting || !title.trim()}
                  whileTap={{ scale: 0.97 }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Posting...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" aria-hidden="true" />
                      <span>{reportType === 'lost' ? 'Post lost report' : 'Post found item'}</span>
                    </>
                  )}
                </motion.button>
              </div>
        </motion.form>
      </aside>

      {/* Right Fullscreen Reports Feed */}
      <div className="lg:flex-1 min-w-0 lg:min-h-0 lg:overflow-y-auto p-4 sm:p-6 space-y-4">
        {errorBanner && (
          <div
            role="alert"
            className="flex items-start gap-2.5 px-4 py-3 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 rounded-xl text-sm text-red-700 dark:text-red-200"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{errorBanner}</span>
          </div>
        )}

        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg sm:text-xl font-bold text-[#1C1014] dark:text-white">
            Recent Reports{' '}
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
                    className="h-40 bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 rounded-2xl animate-pulse"
                  />
                ))}
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 rounded-2xl px-6 py-14 text-center">
                <div className="w-12 h-12 rounded-2xl bg-[#FAF5F6] dark:bg-rose-950/60 border border-[#E7D5DA] dark:border-rose-900 flex items-center justify-center mx-auto mb-4">
                  <PackageSearch className="w-6 h-6 text-[#881337] dark:text-rose-300" aria-hidden="true" />
                </div>
                <h2 className="font-serif text-xl sm:text-2xl font-semibold text-zinc-900 dark:text-white mb-1.5">
                  {items.length === 0 ? 'No Lost & Found reports yet' : 'No matching items'}
                </h2>
                <p className="text-sm sm:text-base text-zinc-500 dark:text-zinc-200">
                  {items.length === 0
                    ? 'Report a lost belonging or post a found item using the form.'
                    : 'Try another filter or search keyword.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <AnimatePresence initial={false}>
                  {filteredItems.map((item) => {
                    const isOwn = item.user_id === user.id;
                    const authorLabel = isOwn
                      ? `${displayName} (You)`
                      : item.author_name || 'Member';
                    const images = item.media.filter((m) => m.type === 'image');

                    return (
                      <motion.article
                        key={item.id}
                        layout="position"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.98 }}
                        transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                        className="bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 rounded-2xl p-4 sm:p-5 space-y-3 flex flex-col justify-between"
                      >
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-start justify-between gap-2.5">
                            <div className="min-w-0 flex-1">
                              <h3 className="text-base sm:text-lg font-semibold text-zinc-900 dark:text-white leading-snug">
                                {item.title}
                              </h3>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[13px] font-mono text-zinc-500 dark:text-zinc-200 tabular-nums">
                                <span
                                  className={`font-semibold ${
                                    item.report_type === 'lost' ? 'text-[#9F1239] dark:text-rose-300' : 'text-emerald-700 dark:text-emerald-300'
                                  }`}
                                >
                                  {item.report_type === 'lost' ? 'Lost' : 'Found'}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={
                                    item.status === 'resolved'
                                      ? 'text-emerald-700 dark:text-emerald-300 font-semibold'
                                      : 'text-zinc-700 dark:text-zinc-200'
                                  }
                                >
                                  {item.status === 'resolved' ? 'Claimed / Returned' : 'Active'}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1">
                                  <span>By {authorLabel}</span>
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
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{item.item_date || formatDate(item.created_at)}</span>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              {onToggleSave && (() => {
                                const isSaved = Boolean(savedSourceIds?.has(`lost-found:${item.id}`));
                                return (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onToggleSave({
                                        item_type: 'lost-found',
                                        source_id: item.id,
                                        title: `${item.report_type === 'lost' ? 'Lost' : 'Found'}: ${item.title}`,
                                        excerpt: item.description || item.location || 'Lost & Found report',
                                        author_label: item.author_name || 'Member',
                                        thumbnail_url: images[0]?.url ?? '',
                                      })
                                    }
                                    aria-label={isSaved ? 'Remove from Saved Posts' : 'Save report'}
                                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[38px] text-[13px] font-semibold rounded-lg border transition-colors cursor-pointer ${
                                      isSaved
                                        ? 'bg-[#4C0519] border-[#4C0519] text-white'
                                        : 'bg-[#FCF9FA] dark:bg-zinc-800 border-[#E7D5DA] dark:border-zinc-700 text-[#5C434B] dark:text-zinc-100 hover:text-[#4C0519] dark:hover:text-white'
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
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[38px] text-[13px] font-medium text-zinc-700 dark:text-zinc-100 hover:text-[#4C0519] dark:hover:text-white bg-[#FCF9FA] dark:bg-zinc-800 border border-[#E7D5DA] dark:border-zinc-700 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5 text-[#881337] dark:text-rose-300" aria-hidden="true" />
                                    <span>{item.status === 'resolved' ? 'Reopen' : 'Mark claimed'}</span>
                                  </button>

                                  {confirmDeleteId === item.id ? (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleDelete(item)}
                                        disabled={deletingId === item.id}
                                        className="px-2.5 py-1.5 min-h-[38px] text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                                      >
                                        Confirm
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteId(null)}
                                        className="px-2.5 py-1.5 min-h-[38px] text-xs text-zinc-600 dark:text-zinc-200 bg-zinc-100 dark:bg-zinc-800 rounded-lg cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(item.id)}
                                      aria-label="Delete report"
                                      className="min-h-[38px] min-w-[38px] flex items-center justify-center text-zinc-400 dark:text-zinc-300 hover:text-red-700 dark:hover:text-red-400 rounded-lg cursor-pointer"
                                    >
                                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </div>

                          {item.description && (
                            <ExpandableText
                              text={item.description}
                              maxChars={260}
                              maxLines={5}
                              className="text-[15px] leading-[1.45] text-zinc-700 dark:text-zinc-100"
                            />
                          )}

                          {(item.location || (item.contact_info && !isOwnerEmail(item.contact_info))) && (
                            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[14px] text-zinc-600 dark:text-zinc-200 pt-1">
                              {item.location && (
                                <span className="inline-flex items-center gap-1.5">
                                  <MapPin className="w-4 h-4 text-[#881337] dark:text-rose-300" aria-hidden="true" />
                                  <span>{item.location}</span>
                                </span>
                              )}
                              {item.contact_info && !isOwnerEmail(item.contact_info) && (
                                <span className="inline-flex items-center gap-1.5">
                                  <Phone className="w-4 h-4 text-[#881337] dark:text-rose-300" aria-hidden="true" />
                                  <span>{item.contact_info}</span>
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        {images.length > 0 && (
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                            {images.map((img, idx) => (
                              <button
                                key={`${item.id}-img-${idx}`}
                                type="button"
                                onClick={() => setLightboxUrl(img.url)}
                                className="aspect-[4/3] rounded-xl overflow-hidden border border-[#E7D5DA] dark:border-zinc-700 bg-zinc-100 dark:bg-zinc-800 cursor-zoom-in"
                              >
                                <img
                                  src={img.url}
                                  alt={item.title}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              </button>
                            ))}
                          </div>
                        )}
                      </motion.article>
                    );
                  })}
                </AnimatePresence>
              </div>
            )}
      </div>

      <AnimatePresence>
        {lightboxUrl && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setLightboxUrl(null)}
            className="fixed inset-0 z-50 bg-zinc-950/90 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Item photo viewer"
          >
            <button
              type="button"
              onClick={() => setLightboxUrl(null)}
              aria-label="Close photo"
              className="absolute top-4 right-4 w-11 h-11 rounded-full bg-zinc-900/80 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
            <img
              src={lightboxUrl}
              alt="Lost and found item"
              referrerPolicy="no-referrer"
              className="max-w-full max-h-[85vh] object-contain rounded-xl"
              onClick={(e) => e.stopPropagation()}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
