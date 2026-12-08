import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  ExternalLink,
  Globe2,
  Heart,
  Image as ImageIcon,
  Loader2,
  Lock,
  MessageSquare,
  Send,
  Share2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  createPhotoComment,
  deletePhotoComment,
  deleteUserPhoto,
  togglePhotoReaction,
  updateUserPhoto,
} from '../services/photosService';
import {
  PHOTO_CAPTION_MAX,
  type PhotoAlbumRecord,
  type PhotoCommentRecord,
  type PhotoPrivacy,
  type PhotoReactionRecord,
  type UserPhotoRecord,
} from '../types/photos';
import { type FeedReactionType, REACTION_OPTIONS } from '../types/social';
import { UserBadges } from './RoleBadge';
import { useToast } from './ToastProvider';

export interface PhotoOwnerSummary {
  user_id: string;
  display_name: string;
  avatar_url: string;
  is_owner: boolean;
  is_developer?: boolean;
  is_verified: boolean;
}

interface PhotoViewerModalProps {
  photos: UserPhotoRecord[];
  activeIndex: number;
  owner: PhotoOwnerSummary;
  albums: PhotoAlbumRecord[];
  reactions: PhotoReactionRecord[];
  comments: PhotoCommentRecord[];
  currentUserId: string;
  currentUserName: string;
  currentUserAvatar: string;
  currentUserIsOwner: boolean;
  currentUserIsVerified: boolean;
  canDownload: boolean;
  onClose: () => void;
  onChangeIndex: (nextIndex: number) => void;
  onPhotoUpdated: (photo: UserPhotoRecord) => void;
  onPhotoDeleted: (photoId: string) => void;
  onEngagementChanged: () => void;
  onSetAsAvatar?: (photo: UserPhotoRecord) => void;
  onSetAsCover?: (photo: UserPhotoRecord) => void;
  onOpenOriginalPost?: (postId: string) => void;
  onOpenProfile?: (userId: string) => void;
}

function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'U'
  );
}

function formatPhotoDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return 'Recently';
  }
}

export function PhotoViewerModal({
  photos,
  activeIndex,
  owner,
  albums,
  reactions,
  comments,
  currentUserId,
  currentUserName,
  currentUserAvatar,
  currentUserIsOwner,
  currentUserIsVerified,
  canDownload,
  onClose,
  onChangeIndex,
  onPhotoUpdated,
  onPhotoDeleted,
  onEngagementChanged,
  onSetAsAvatar,
  onSetAsCover,
  onOpenOriginalPost,
  onOpenProfile,
}: PhotoViewerModalProps) {
  const { showToast } = useToast();
  const photo = photos[activeIndex] ?? null;
  const isOwner = Boolean(photo && photo.user_id === currentUserId);

  const [isEditingDetails, setIsEditingDetails] = useState(false);
  const [captionDraft, setCaptionDraft] = useState('');
  const [privacyDraft, setPrivacyDraft] = useState<PhotoPrivacy>('public');
  const [albumIdDraft, setAlbumIdDraft] = useState<string>('');
  const [isSavingDetails, setIsSavingDetails] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const [commentDraft, setCommentDraft] = useState('');
  const [isSendingComment, setIsSendingComment] = useState(false);
  const [isReacting, setIsReacting] = useState(false);

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!photo) return;
    setIsEditingDetails(false);
    setCaptionDraft(photo.caption);
    setPrivacyDraft(photo.privacy);
    setAlbumIdDraft(photo.album_id ?? '');
    setCommentDraft('');
  }, [photo?.id]);

  useEffect(() => {
    if (!photo) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft' && photos.length > 1) {
        e.preventDefault();
        onChangeIndex((activeIndex - 1 + photos.length) % photos.length);
      } else if (e.key === 'ArrowRight' && photos.length > 1) {
        e.preventDefault();
        onChangeIndex((activeIndex + 1) % photos.length);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [photo, activeIndex, photos.length, onChangeIndex, onClose]);

  const photoReactions = useMemo(
    () => (photo ? reactions.filter((r) => r.photo_id === photo.id) : []),
    [reactions, photo],
  );
  const photoComments = useMemo(
    () => (photo ? comments.filter((c) => c.photo_id === photo.id) : []),
    [comments, photo],
  );

  const myReaction = useMemo(
    () => photoReactions.find((r) => r.user_id === currentUserId)?.reaction ?? null,
    [photoReactions, currentUserId],
  );

  if (!photo) return null;

  async function handleSaveDetails() {
    if (!photo || !isOwner || isSavingDetails) return;
    setIsSavingDetails(true);
    try {
      const updated = await updateUserPhoto({
        photoId: photo.id,
        userId: currentUserId,
        caption: captionDraft,
        privacy: privacyDraft,
        albumId: albumIdDraft || null,
      });
      if (updated) {
        onPhotoUpdated(updated);
      }
      setIsEditingDetails(false);
      showToast({ type: 'success', title: 'Photo details saved' });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Could not update photo',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsSavingDetails(false);
    }
  }

  async function handleDelete() {
    if (!photo || !isOwner || isDeleting) return;
    setIsDeleting(true);
    try {
      await deleteUserPhoto(photo, currentUserId);
      onPhotoDeleted(photo.id);
      showToast({ type: 'info', title: 'Photo deleted' });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Could not delete photo',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsDeleting(false);
    }
  }

  async function handleReaction(reaction: FeedReactionType) {
    if (!photo || isReacting) return;
    setIsReacting(true);
    try {
      await togglePhotoReaction({
        photoId: photo.id,
        userId: currentUserId,
        userName: currentUserName,
        userAvatar: currentUserAvatar,
        reaction,
        currentReaction: myReaction,
      });
      onEngagementChanged();
    } finally {
      setIsReacting(false);
    }
  }

  async function handleAddComment(e: React.FormEvent) {
    e.preventDefault();
    if (!photo || !commentDraft.trim() || isSendingComment) return;
    setIsSendingComment(true);
    try {
      await createPhotoComment({
        photoId: photo.id,
        userId: currentUserId,
        authorName: currentUserName,
        authorAvatar: currentUserAvatar,
        authorIsOwner: currentUserIsOwner,
        authorIsVerified: currentUserIsVerified,
        body: commentDraft,
      });
      setCommentDraft('');
      onEngagementChanged();
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Could not post comment',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsSendingComment(false);
    }
  }

  async function handleDownload() {
    if (!photo || !canDownload) return;
    try {
      const response = await fetch(photo.image_url, { mode: 'cors' });
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `onewall-photo-${photo.id.slice(0, 8)}.jpg`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch {
      const a = document.createElement('a');
      a.href = photo.image_url;
      a.download = `onewall-photo-${photo.id.slice(0, 8)}.jpg`;
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
  }

  async function handleShare() {
    if (!photo) return;
    const shareText = photo.caption
      ? `${owner.display_name} on ONEWALL: "${photo.caption}"`
      : `${owner.display_name}'s photo on ONEWALL`;
    try {
      await navigator.clipboard.writeText(photo.image_url);
      showToast({
        type: 'success',
        title: 'Photo link copied',
        message: shareText,
      });
    } catch {
      showToast({ type: 'error', title: 'Could not copy photo link' });
    }
  }

  const PrivacyIcon =
    photo.privacy === 'only_me' ? Lock : photo.privacy === 'friends' ? Users : Globe2;
  const privacyLabel =
    photo.privacy === 'only_me' ? 'Only Me' : photo.privacy === 'friends' ? 'Friends' : 'Public';

  return (
    <div
      className="fixed inset-0 z-[75] bg-black/92 backdrop-blur-md flex flex-col lg:flex-row overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Photo viewer"
    >
      {/* Main Image Stage */}
      <div
        onTouchStart={(e) => {
          const touch = e.touches[0];
          if (touch) touchStartRef.current = { x: touch.clientX, y: touch.clientY };
        }}
        onTouchEnd={(e) => {
          const start = touchStartRef.current;
          touchStartRef.current = null;
          const end = e.changedTouches[0];
          if (!start || !end || photos.length <= 1) return;
          const dx = end.clientX - start.x;
          const dy = Math.abs(end.clientY - start.y);
          if (Math.abs(dx) > 48 && dy < 80) {
            if (dx < 0) onChangeIndex((activeIndex + 1) % photos.length);
            else onChangeIndex((activeIndex - 1 + photos.length) % photos.length);
          }
        }}
        className="relative flex-1 min-h-[45vh] lg:min-h-0 flex items-center justify-center p-4 sm:p-8 select-none"
      >
        <div className="absolute top-3 left-3 right-3 z-20 flex items-center justify-between gap-2">
          <div className="px-3 py-1.5 rounded-xl bg-black/55 backdrop-blur-md text-white text-xs font-mono tabular-nums border border-white/15">
            {activeIndex + 1} / {photos.length}
          </div>

          <div className="flex items-center gap-2">
            {canDownload && (
              <button
                type="button"
                onClick={() => void handleDownload()}
                aria-label="Download photo"
                title="Download photo"
                className="p-2.5 rounded-full bg-black/55 hover:bg-black/75 text-white border border-white/15 cursor-pointer"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close photo viewer"
              className="p-2.5 rounded-full bg-black/55 hover:bg-black/75 text-white border border-white/15 cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {photos.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => onChangeIndex((activeIndex - 1 + photos.length) % photos.length)}
              aria-label="Previous photo"
              className="absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 z-20 p-2.5 sm:p-3 rounded-full bg-black/55 hover:bg-black/80 text-white border border-white/15 cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onChangeIndex((activeIndex + 1) % photos.length)}
              aria-label="Next photo"
              className="absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 z-20 p-2.5 sm:p-3 rounded-full bg-black/55 hover:bg-black/80 text-white border border-white/15 cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" aria-hidden="true" />
            </button>
          </>
        )}

        <img
          src={photo.image_url}
          alt={photo.caption || `${owner.display_name}'s photo`}
          referrerPolicy="no-referrer"
          className="max-w-full max-h-[52dvh] lg:max-h-[90dvh] object-contain rounded-xl shadow-2xl"
        />
      </div>

      {/* Right Details & Engagement Panel */}
      <aside className="w-full lg:w-[400px] xl:w-[430px] max-h-[48dvh] lg:max-h-full flex flex-col bg-white/95 dark:bg-zinc-950/95 backdrop-blur-xl border-t lg:border-t-0 lg:border-l border-black/10 dark:border-white/10 text-[#1C1014] dark:text-zinc-100">
        {/* Owner Header */}
        <div className="p-4 border-b border-black/[0.07] dark:border-white/[0.08] flex items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => {
              onOpenProfile?.(owner.user_id);
              onClose();
            }}
            className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
          >
            {owner.avatar_url ? (
              <img
                src={owner.avatar_url}
                alt={owner.display_name}
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-full object-cover border border-[#DEC7CE] dark:border-zinc-700 shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#580B1F] to-[#9F1239] text-white text-xs font-bold flex items-center justify-center shrink-0">
                {getInitials(owner.display_name)}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-sm font-bold truncate">{owner.display_name}</span>
                <UserBadges
                  isOwner={owner.is_owner}
                  isDeveloper={owner.is_developer}
                  isVerified={owner.is_verified}
                  compact
                />
              </div>
              <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#6B5058] dark:text-zinc-400">
                <span>{formatPhotoDate(photo.created_at)}</span>
                <span aria-hidden="true">·</span>
                <PrivacyIcon className="w-3 h-3" aria-hidden="true" />
                <span>{privacyLabel}</span>
              </div>
            </div>
          </button>

          {photo.feed_post_id && onOpenOriginalPost && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenOriginalPost(photo.feed_post_id!);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg glass-subtle text-xs font-semibold text-[#881337] dark:text-rose-300 shrink-0 cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Original Post</span>
            </button>
          )}
        </div>

        {/* Scrollable Caption + Owner Tools + Comments */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {isEditingDetails && isOwner ? (
            <div className="p-3 rounded-2xl glass-subtle space-y-2.5">
              <textarea
                rows={3}
                maxLength={PHOTO_CAPTION_MAX}
                value={captionDraft}
                onChange={(e) => setCaptionDraft(e.target.value)}
                placeholder="Write a caption for this photo..."
                className="w-full px-3 py-2 text-xs sm:text-sm glass-input rounded-xl focus:outline-none focus:border-[#881337]"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={albumIdDraft}
                  onChange={(e) => setAlbumIdDraft(e.target.value)}
                  className="px-2.5 py-1.5 text-xs glass-input rounded-lg"
                >
                  <option value="">No Album</option>
                  {albums.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                <select
                  value={privacyDraft}
                  onChange={(e) => setPrivacyDraft(e.target.value as PhotoPrivacy)}
                  className="px-2.5 py-1.5 text-xs glass-input rounded-lg"
                >
                  <option value="public">Public</option>
                  <option value="friends">Friends</option>
                  <option value="only_me">Only Me</option>
                </select>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditingDetails(false)}
                  className="px-3 py-1.5 rounded-lg glass-subtle text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSavingDetails}
                  onClick={() => void handleSaveDetails()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#881337] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {isSavingDetails ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>Save</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-sm leading-relaxed whitespace-pre-wrap">
                {photo.caption ? (
                  photo.caption
                ) : (
                  <span className="text-[#6B5058] dark:text-zinc-400 italic">No caption</span>
                )}
              </p>

              {isOwner && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setIsEditingDetails(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg glass-subtle text-xs font-semibold cursor-pointer"
                  >
                    <Edit3 className="w-3 h-3" aria-hidden="true" />
                    <span>Edit Caption</span>
                  </button>
                  {onSetAsAvatar && (
                    <button
                      type="button"
                      onClick={() => onSetAsAvatar(photo)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg glass-subtle text-xs font-semibold cursor-pointer"
                    >
                      <Camera className="w-3 h-3" aria-hidden="true" />
                      <span>Use as Avatar</span>
                    </button>
                  )}
                  {onSetAsCover && (
                    <button
                      type="button"
                      onClick={() => onSetAsCover(photo)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg glass-subtle text-xs font-semibold cursor-pointer"
                    >
                      <ImageIcon className="w-3 h-3" aria-hidden="true" />
                      <span>Use as Cover</span>
                    </button>
                  )}
                  {!photo.id.startsWith('feed-') && (
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => void handleDelete()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-500/10 text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                      <span>{isDeleting ? 'Deleting...' : 'Delete'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Engagement Bar */}
          <div className="py-2.5 border-y border-black/[0.06] dark:border-white/[0.08] space-y-2.5">
            <div className="flex items-center justify-between text-xs text-[#6B5058] dark:text-zinc-400 tabular-nums">
              <span className="inline-flex items-center gap-1 font-semibold">
                <Heart className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                {photoReactions.length} reaction{photoReactions.length === 1 ? '' : 's'}
              </span>
              <span className="inline-flex items-center gap-1 font-semibold">
                <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                {photoComments.length} comment{photoComments.length === 1 ? '' : 's'}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex items-center gap-1">
                {REACTION_OPTIONS.map((opt) => {
                  const active = myReaction === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isReacting}
                      onClick={() => void handleReaction(opt.id)}
                      title={opt.label}
                      className={`px-2 py-1 rounded-lg text-xs border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#881337] text-white border-[#881337]'
                          : 'glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80'
                      }`}
                    >
                      <span>{opt.symbol}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => void handleShare()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg glass-subtle text-xs font-semibold cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Share</span>
              </button>
            </div>
          </div>

          {/* Comments List */}
          <div className="space-y-2.5">
            {photoComments.length === 0 ? (
              <p className="text-xs text-[#6B5058] dark:text-zinc-400 text-center py-4">
                No comments yet. Be the first to comment on this photo.
              </p>
            ) : (
              photoComments.map((c) => (
                <div key={c.id} className="flex items-start gap-2.5 group">
                  {c.author_avatar ? (
                    <img
                      src={c.author_avatar}
                      alt={c.author_name}
                      referrerPolicy="no-referrer"
                      className="w-7 h-7 rounded-full object-cover border border-[#DEC7CE] dark:border-zinc-700 shrink-0"
                    />
                  ) : (
                    <span className="w-7 h-7 rounded-full bg-[#881337] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                      {getInitials(c.author_name)}
                    </span>
                  )}
                  <div className="min-w-0 flex-1 rounded-xl glass-subtle px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold truncate">{c.author_name}</span>
                      {(c.user_id === currentUserId || isOwner) && (
                        <button
                          type="button"
                          onClick={() =>
                            void deletePhotoComment(c.id, c.user_id).then(onEngagementChanged)
                          }
                          aria-label="Delete comment"
                          className="text-[#8E737B] hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                    <p className="text-xs leading-relaxed mt-0.5 whitespace-pre-wrap">{c.body}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Comment Input Footer */}
        <form
          onSubmit={handleAddComment}
          className="p-3 border-t border-black/[0.07] dark:border-white/[0.08] flex items-center gap-2"
        >
          <input
            type="text"
            maxLength={800}
            value={commentDraft}
            onChange={(e) => setCommentDraft(e.target.value)}
            placeholder="Write a comment..."
            className="flex-1 px-3.5 py-2 text-xs sm:text-sm glass-input rounded-full focus:outline-none focus:border-[#881337]"
          />
          <button
            type="submit"
            disabled={!commentDraft.trim() || isSendingComment}
            aria-label="Send comment"
            className="p-2.5 rounded-full bg-[#881337] hover:bg-[#6D102A] text-white cursor-pointer disabled:opacity-50 shrink-0"
          >
            {isSendingComment ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </form>
      </aside>
    </div>
  );
}
