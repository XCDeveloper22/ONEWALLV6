import type { User } from '@supabase/supabase-js';
import {
  BadgeCheck,
  BookMarked,
  Clock,
  ExternalLink,
  FileText,
  GraduationCap,
  HelpCircle,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createTutoringListing,
  createTutoringReview,
  deleteTutoringListing,
  fetchTutoringBundle,
} from '../services/communityPlusService';
import {
  DOCUMENT_ACCEPT_ATTR,
  uploadFeedMediaFiles,
  validateFeedFile,
} from '../services/feedService';
import {
  TUTORING_SUBJECTS,
  type TutoringListingRecord,
  type TutoringListingType,
  type TutoringReviewRecord,
} from '../types/communityPlus';
import { ExpandableText } from './ExpandableText';
import type { ResolvedMemberProfile } from './ProfileView';
import { useToast } from './ToastProvider';

interface TutoringViewProps {
  user: User;
  displayName: string;
  avatarUrl: string | null;
  isOwner: boolean;
  membersMap?: Record<string, ResolvedMemberProfile>;
  searchQuery?: string;
  onOpenProfile: (userId: string) => void;
  onStartPrivateMessage: (userId: string) => void;
}

function sanitizeExternalUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

export function TutoringView({
  user,
  displayName,
  avatarUrl,
  isOwner,
  membersMap,
  searchQuery = '',
  onOpenProfile,
  onStartPrivateMessage,
}: TutoringViewProps) {
  const { showToast } = useToast();
  const [listings, setListings] = useState<TutoringListingRecord[]>([]);
  const [reviews, setReviews] = useState<TutoringReviewRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [typeFilter, setTypeFilter] = useState<'all' | TutoringListingType>('all');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');

  // Create listing modal
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [listingType, setListingType] = useState<TutoringListingType>('offer');
  const [subject, setSubject] = useState<string>(TUTORING_SUBJECTS[0]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [availability, setAvailability] = useState('');
  const [noteUrl, setNoteUrl] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isUploadingFile, setIsUploadingFile] = useState(false);
  const [isVerifiedNotes, setIsVerifiedNotes] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Review drawer state per listing
  const [reviewListingId, setReviewListingId] = useState<string | null>(null);
  const [rating, setRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);

  const loadTutoring = useCallback(
    async (quiet = false) => {
      if (!quiet) setIsLoading(true);
      else setIsRefreshing(true);
      try {
        const bundle = await fetchTutoringBundle();
        setListings(bundle.listings);
        setReviews(bundle.reviews);
      } catch (err) {
        showToast({
          type: 'error',
          title: 'Could not load Tutoring Board',
          message: err instanceof Error ? err.message : 'Please try again.',
        });
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [showToast],
  );

  useEffect(() => {
    void loadTutoring(false);
  }, [loadTutoring]);

  const reviewsByListing = useMemo(() => {
    const map = new Map<string, TutoringReviewRecord[]>();
    for (const r of reviews) {
      const list = map.get(r.listing_id) ?? [];
      list.push(r);
      map.set(r.listing_id, list);
    }
    return map;
  }, [reviews]);

  const visibleListings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return listings.filter((item) => {
      if (typeFilter !== 'all' && item.listing_type !== typeFilter) return false;
      if (subjectFilter !== 'all' && item.subject !== subjectFilter) return false;
      if (q) {
        const resolvedAuthor =
          item.user_id === user.id
            ? displayName
            : membersMap?.[item.user_id]?.display_name?.trim() || item.author_name;
        const hay = `${item.title} ${item.description} ${item.subject} ${resolvedAuthor}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [listings, typeFilter, subjectFilter, searchQuery, user.id, displayName, membersMap]);

  async function handleTutoringFileUpload(fileList: FileList | null) {
    const file = fileList?.[0];
    if (!file || isUploadingFile) return;

    const validation = validateFeedFile(file);
    if ('error' in validation) {
      showToast({
        type: 'warning',
        title: 'Unsupported file',
        message: validation.error,
      });
      return;
    }

    setIsUploadingFile(true);
    try {
      const uploaded = await uploadFeedMediaFiles(user.id, [file]);
      const first = uploaded[0];
      if (!first) {
        throw new Error('No file URL returned after upload.');
      }
      setNoteUrl(first.url);
      setUploadedFileName(first.name);
      if (!title.trim()) {
        const cleanTitle = first.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
        if (cleanTitle) setTitle(cleanTitle);
      }
      showToast({
        type: 'success',
        title: 'Notes file attached',
        message: first.name,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'File upload failed',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsUploadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleCreateListing(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || isCreating || isUploadingFile) return;
    const cleanNoteUrl = sanitizeExternalUrl(noteUrl);
    if (noteUrl.trim() && !cleanNoteUrl) {
      showToast({
        type: 'warning',
        title: 'Invalid note URL',
        message: 'Links must start with https:// or http://',
      });
      return;
    }
    setIsCreating(true);
    try {
      const created = await createTutoringListing({
        userId: user.id,
        authorName: displayName,
        authorAvatar: avatarUrl ?? '',
        listingType,
        subject,
        title,
        description,
        availability,
        noteUrl: cleanNoteUrl,
        isVerifiedNotes: listingType === 'notes' && isVerifiedNotes,
      });
      setListings((prev) => [created, ...prev]);
      setIsCreateOpen(false);
      setTitle('');
      setDescription('');
      setAvailability('');
      setNoteUrl('');
      setUploadedFileName('');
      setIsDraggingFile(false);
      setIsVerifiedNotes(false);
      showToast({ type: 'success', title: 'Listing published to Tutoring Board' });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Could not publish listing',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsCreating(false);
    }
  }

  async function handleAddReview(e: React.FormEvent, listingId: string) {
    e.preventDefault();
    if (isSubmittingReview) return;
    setIsSubmittingReview(true);
    try {
      const created = await createTutoringReview({
        listingId,
        reviewerId: user.id,
        reviewerName: displayName,
        rating,
        comment: reviewComment,
      });
      setReviews((prev) => [created, ...prev]);
      setReviewComment('');
      setRating(5);
      showToast({ type: 'success', title: 'Helpful rating submitted' });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Could not submit rating',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsSubmittingReview(false);
    }
  }

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-transparent text-[#1C1014] dark:text-zinc-100">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-5 pb-12">
        {/* Header */}
        <div className="glass-surface rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_1px_2px_rgba(28,16,20,0.05)]">
          <div className="space-y-1">
            <h1 className="font-serif text-2xl sm:text-3xl font-bold tracking-tight">
              Peer Tutoring &amp; Notes Exchange
            </h1>
            <p className="text-sm text-[#5C434B] dark:text-zinc-400">
              Offer study help, request a peer tutor, share verified lecture notes, and rate helpful mentors.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadTutoring(true)}
              disabled={isRefreshing}
              aria-label="Refresh tutoring board"
              className="min-h-[42px] min-w-[42px] rounded-xl glass-subtle flex items-center justify-center cursor-pointer"
            >
              <RefreshCw
                className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>
            <button
              type="button"
              onClick={() => setIsCreateOpen(true)}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Post Listing</span>
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="glass-surface rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
            {(
              [
                { id: 'all', label: `All (${listings.length})` },
                { id: 'offer', label: 'Offering Help' },
                { id: 'request', label: 'Study Requests' },
                { id: 'notes', label: 'Verified Notes' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTypeFilter(tab.id)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors tabular-nums ${
                  typeFilter === tab.id
                    ? 'bg-[#881337] text-white shadow-sm'
                    : 'glass-subtle text-[#5C434B] dark:text-zinc-300'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            aria-label="Filter by subject"
            className="min-h-[40px] px-3 rounded-xl glass-input focus:border-[#881337] text-xs font-semibold shrink-0"
          >
            <option value="all">All Subjects</option>
            {TUTORING_SUBJECTS.map((subj) => (
              <option key={subj} value={subj}>
                {subj}
              </option>
            ))}
          </select>
        </div>

        {/* Listings */}
        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-52 rounded-2xl glass-surface opacity-70"
              />
            ))}
          </div>
        ) : visibleListings.length === 0 ? (
          <div className="glass-surface rounded-2xl p-12 text-center space-y-3">
            <GraduationCap className="w-9 h-9 mx-auto text-[#881337]/70" aria-hidden="true" />
            <h2 className="font-serif text-xl font-semibold">No Tutoring Listings Yet</h2>
            <p className="text-sm text-[#5C434B] dark:text-zinc-400 max-w-md mx-auto">
              Offer help in your best subject, ask for a study partner, or share verified lecture notes.
            </p>
            <button
              type="button"
              onClick={() => setIsCreateOpen(true)}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold cursor-pointer"
            >
              Post a Listing
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {visibleListings.map((item) => {
              const itemReviews = reviewsByListing.get(item.id) ?? [];
              const avgRating =
                itemReviews.length > 0
                  ? (
                      itemReviews.reduce((sum, r) => sum + r.rating, 0) / itemReviews.length
                    ).toFixed(1)
                  : null;
              const cleanNote = sanitizeExternalUrl(item.note_url);
              const isReviewOpen = reviewListingId === item.id;

              return (
                <article
                  key={item.id}
                  className="glass-surface rounded-2xl p-5 h-full flex flex-col justify-between gap-4 shadow-[0_1px_2px_rgba(28,16,20,0.05)]"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <p className="text-[11px] font-mono uppercase tracking-wider text-[#881337] dark:text-rose-300 font-semibold flex items-center gap-1.5 min-w-0">
                          {item.listing_type === 'offer' ? (
                            <GraduationCap className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          ) : item.listing_type === 'request' ? (
                            <HelpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          ) : (
                            <BookMarked className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          )}
                          <span className="truncate">
                            {item.listing_type === 'offer'
                              ? 'Offering Tutoring'
                              : item.listing_type === 'request'
                                ? 'Help Request'
                                : 'Lecture Notes'}
                            {' · '}
                            {item.subject}
                          </span>
                        </p>
                        <h2 className="font-serif text-lg font-bold leading-snug line-clamp-2">
                          {item.title}
                        </h2>
                      </div>

                      {(item.user_id === user.id || isOwner) && (
                        <button
                          type="button"
                          onClick={() =>
                            void deleteTutoringListing(item.id).then(() =>
                              setListings((prev) => prev.filter((l) => l.id !== item.id)),
                            )
                          }
                          aria-label="Delete listing"
                          className="p-1.5 text-[#8E737B] hover:text-red-600 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    {item.description && (
                      <ExpandableText
                        text={item.description}
                        maxChars={135}
                        maxLines={3}
                        scrollMaxHeightClass="max-h-36"
                        className="text-sm text-[#4C3940] dark:text-zinc-300 leading-relaxed"
                      />
                    )}

                    <div className="flex flex-wrap items-center gap-3 text-xs text-[#6B5058] dark:text-zinc-400">
                      {item.availability && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                          {item.availability}
                        </span>
                      )}
                      {item.is_verified_notes && (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                          <BadgeCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          Verified Notes
                        </span>
                      )}
                      {avgRating && (
                        <span className="inline-flex items-center gap-1 font-mono font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                          <Star className="w-3.5 h-3.5 fill-amber-500" aria-hidden="true" />
                          {avgRating} ({itemReviews.length})
                        </span>
                      )}
                    </div>

                    {cleanNote && (
                      <a
                        href={cleanNote}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl glass-subtle text-xs font-semibold text-[#881337] dark:text-rose-300 hover:underline"
                      >
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Open Shared Notes / Resource</span>
                      </a>
                    )}
                  </div>

                  <div className="space-y-3 pt-3 border-t border-black/[0.06] dark:border-white/[0.08]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenProfile(item.user_id)}
                        className="text-xs font-semibold hover:underline cursor-pointer"
                      >
                        Posted by{' '}
                        {item.user_id === user.id
                          ? displayName
                          : membersMap?.[item.user_id]?.display_name?.trim() ||
                            item.author_name}
                      </button>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setReviewListingId((prev) => (prev === item.id ? null : item.id))
                          }
                          className="min-h-[38px] px-3 rounded-xl glass-subtle text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Star className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
                          <span>Ratings ({itemReviews.length})</span>
                        </button>

                        {item.user_id !== user.id && (
                          <button
                            type="button"
                            onClick={() => onStartPrivateMessage(item.user_id)}
                            className="min-h-[38px] px-3.5 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Message</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {isReviewOpen && (
                      <div className="p-3.5 rounded-xl glass-subtle space-y-3">
                        <form
                          onSubmit={(e) => void handleAddReview(e, item.id)}
                          className="space-y-2"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold">Rate helpfulness</span>
                            <div className="flex items-center gap-1">
                              {[1, 2, 3, 4, 5].map((star) => (
                                <button
                                  key={star}
                                  type="button"
                                  onClick={() => setRating(star)}
                                  aria-label={`Rate ${star} stars`}
                                  className="p-1 cursor-pointer"
                                >
                                  <Star
                                    className={`w-4 h-4 ${
                                      star <= rating
                                        ? 'fill-amber-500 text-amber-500'
                                        : 'text-zinc-300 dark:text-zinc-700'
                                    }`}
                                    aria-hidden="true"
                                  />
                                </button>
                              ))}
                            </div>
                          </div>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={reviewComment}
                              onChange={(e) => setReviewComment(e.target.value)}
                              placeholder="Optional feedback..."
                              className="flex-1 min-w-0 min-h-[36px] px-3 rounded-lg glass-input text-xs focus:outline-none"
                            />
                            <button
                              type="submit"
                              disabled={isSubmittingReview}
                              className="min-h-[36px] px-3 rounded-lg bg-[#881337] text-white text-xs font-semibold cursor-pointer"
                            >
                              Submit
                            </button>
                          </div>
                        </form>

                        {itemReviews.length > 0 && (
                          <div className="space-y-1.5 max-h-40 overflow-y-auto pt-1 border-t border-black/[0.06] dark:border-white/[0.08]">
                            {itemReviews.map((rev) => (
                              <div key={rev.id} className="text-xs space-y-0.5">
                                <div className="flex items-center justify-between">
                                  <span className="font-semibold">
                                    {rev.reviewer_id === user.id
                                      ? displayName
                                      : membersMap?.[rev.reviewer_id]?.display_name?.trim() ||
                                        rev.reviewer_name}
                                  </span>
                                  <span className="font-mono text-amber-600 dark:text-amber-400">
                                    {'★'.repeat(rev.rating)}
                                  </span>
                                </div>
                                {rev.comment && (
                                  <p className="text-[#5C434B] dark:text-zinc-400">{rev.comment}</p>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Listing Modal */}
      {isCreateOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Create Tutoring Listing"
          onClick={() => {
            setIsCreateOpen(false);
            setIsDraggingFile(false);
          }}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreateListing}
            onDragEnter={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setIsDraggingFile(true);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setIsDraggingFile(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (e.currentTarget === e.target) setIsDraggingFile(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setIsDraggingFile(false);
              void handleTutoringFileUpload(e.dataTransfer.files);
            }}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto glass-modal rounded-3xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-xl font-bold">Post on Tutoring Board</h2>
              <button
                type="button"
                onClick={() => {
                  setIsCreateOpen(false);
                  setIsDraggingFile(false);
                }}
                aria-label="Close"
                className="p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Listing Type</label>
                  <select
                    value={listingType}
                    onChange={(e) => setListingType(e.target.value as TutoringListingType)}
                    className="w-full min-h-[42px] px-3 rounded-xl glass-input text-sm"
                  >
                    <option value="offer">Offer Tutoring</option>
                    <option value="request">Request Help</option>
                    <option value="notes">Share Lecture Notes</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Subject</label>
                  <select
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl glass-input text-sm"
                  >
                    {TUTORING_SUBJECTS.map((subj) => (
                      <option key={subj} value={subj}>
                        {subj}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Title *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Calculus II Integration Help / Clean Organic Chem Notes"
                  className="w-full min-h-[42px] px-3.5 rounded-xl glass-input text-sm focus:outline-none focus:border-[#881337]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Description</label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  placeholder="Topics covered, study style, or what you need help with..."
                  className="w-full px-3.5 py-2.5 rounded-xl glass-input text-sm focus:outline-none focus:border-[#881337]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Availability</label>
                  <input
                    type="text"
                    value={availability}
                    onChange={(e) => setAvailability(e.target.value)}
                    placeholder="e.g. Tue/Thu 5–7 PM or Async"
                    className="w-full min-h-[42px] px-3.5 rounded-xl glass-input text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Notes / Resource URL</label>
                  <input
                    type="url"
                    value={noteUrl}
                    onChange={(e) => {
                      setNoteUrl(e.target.value);
                      if (!e.target.value.trim()) setUploadedFileName('');
                    }}
                    placeholder="https://... or drop a file below"
                    className="w-full min-h-[42px] px-3.5 rounded-xl glass-input text-sm"
                  />
                </div>
              </div>

              {/* Drag and Drop File Upload */}
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={`image/*,video/*,${DOCUMENT_ACCEPT_ATTR}`}
                  onChange={(e) => void handleTutoringFileUpload(e.target.files)}
                  className="hidden"
                />
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => !isUploadingFile && fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if ((e.key === 'Enter' || e.key === ' ') && !isUploadingFile) {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  className={`rounded-2xl border-2 border-dashed p-4 text-center transition-colors cursor-pointer ${
                    isDraggingFile
                      ? 'border-[#881337] bg-[#881337]/10 dark:bg-rose-950/35'
                      : 'border-black/15 dark:border-white/15 hover:border-[#881337]/60 glass-subtle'
                  }`}
                >
                  {isUploadingFile ? (
                    <div className="flex items-center justify-center gap-2 py-1 text-xs font-semibold text-[#881337] dark:text-rose-300">
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Uploading file...</span>
                    </div>
                  ) : uploadedFileName && noteUrl ? (
                    <div
                      className="flex items-center justify-between gap-2 text-left"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText
                          className="w-4 h-4 text-[#881337] dark:text-rose-400 shrink-0"
                          aria-hidden="true"
                        />
                        <span className="text-xs font-semibold truncate">{uploadedFileName}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setUploadedFileName('');
                          setNoteUrl('');
                        }}
                        aria-label="Remove attached file"
                        className="min-h-[36px] min-w-[36px] rounded-lg hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center text-[#6B5058] dark:text-zinc-400 cursor-pointer shrink-0"
                      >
                        <X className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <Upload
                        className="w-5 h-5 mx-auto text-[#881337] dark:text-rose-400"
                        aria-hidden="true"
                      />
                      <p className="text-xs font-semibold">
                        Drag &amp; drop notes, PDF, DOCS, slides, or media here
                      </p>
                      <p className="text-[11px] text-[#6B5058] dark:text-zinc-400">
                        or tap to browse files from your device
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {listingType === 'notes' && (
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isVerifiedNotes}
                    onChange={(e) => setIsVerifiedNotes(e.target.checked)}
                    className="accent-[#881337]"
                  />
                  <span>Mark as complete, peer-ready lecture notes</span>
                </label>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setIsCreateOpen(false);
                  setIsDraggingFile(false);
                }}
                className="min-h-[42px] px-4 rounded-xl glass-subtle text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!title.trim() || isCreating || isUploadingFile}
                className="min-h-[42px] px-5 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isCreating && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                <span>Publish Listing</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
