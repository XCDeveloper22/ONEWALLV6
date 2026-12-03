import {
  ArrowLeft,
  ArrowUpDown,
  Camera,
  Check,
  Edit3,
  FolderOpen,
  FolderPlus,
  Globe2,
  Heart,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  Lock,
  MessageSquare,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  createPhotoAlbum,
  deletePhotoAlbum,
  deleteUserPhoto,
  updatePhotoAlbum,
  updateUserPhoto,
} from '../services/photosService';
import {
  ALBUM_DESC_MAX,
  ALBUM_NAME_MAX,
  PHOTO_CAPTION_MAX,
  type PhotoAlbumRecord,
  type PhotoCommentRecord,
  type PhotoPrivacy,
  type PhotoReactionRecord,
  type UserPhotoRecord,
} from '../types/photos';
import { useToast } from './ToastProvider';

const PHOTO_PAGE_SIZE = 24;

function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return 'Recently';
  }
}

function getPrivacyMeta(privacy: PhotoPrivacy) {
  if (privacy === 'only_me') {
    return { label: 'Only Me', Icon: Lock };
  }
  if (privacy === 'friends') {
    return { label: 'Friends', Icon: Users };
  }
  return { label: 'Public', Icon: Globe2 };
}

interface ProfilePhotosTabProps {
  photos: UserPhotoRecord[];
  reactions: PhotoReactionRecord[];
  comments: PhotoCommentRecord[];
  isLoading: boolean;
  isOwnProfile: boolean;
  currentUserId: string;
  profileDisplayName: string;
  onOpenUpload: () => void;
  onOpenViewer: (filteredList: UserPhotoRecord[], index: number) => void;
  onPhotoUpdated: (photo: UserPhotoRecord) => void;
  onPhotoDeleted: (photoId: string) => void;
  onSetAsAvatar: (photo: UserPhotoRecord) => void;
  onSetAsCover: (photo: UserPhotoRecord) => void;
}

export function ProfilePhotosTab({
  photos,
  reactions,
  comments,
  isLoading,
  isOwnProfile,
  currentUserId,
  profileDisplayName,
  onOpenUpload,
  onOpenViewer,
  onPhotoUpdated,
  onPhotoDeleted,
  onSetAsAvatar,
  onSetAsCover,
}: ProfilePhotosTabProps) {
  const { showToast } = useToast();
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'gallery' | 'avatar' | 'cover' | 'feed'>(
    'all',
  );
  const [visibleCount, setVisibleCount] = useState(PHOTO_PAGE_SIZE);
  const [editingPhotoId, setEditingPhotoId] = useState<string | null>(null);
  const [captionDraft, setCaptionDraft] = useState('');
  const [isSavingCaption, setIsSavingCaption] = useState(false);

  const reactionCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const r of reactions) {
      map[r.photo_id] = (map[r.photo_id] || 0) + 1;
    }
    return map;
  }, [reactions]);

  const commentCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of comments) {
      map[c.photo_id] = (map[c.photo_id] || 0) + 1;
    }
    return map;
  }, [comments]);

  const filteredPhotos = useMemo(() => {
    const list = photos.filter((p) => (sourceFilter === 'all' ? true : p.source === sourceFilter));
    return list.sort((a, b) => {
      const diff = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      return sortOrder === 'newest' ? -diff : diff;
    });
  }, [photos, sourceFilter, sortOrder]);

  const visiblePhotos = filteredPhotos.slice(0, visibleCount);

  async function handleSaveCaption(photo: UserPhotoRecord) {
    if (!isOwnProfile || isSavingCaption) return;
    setIsSavingCaption(true);
    try {
      const updated = await updateUserPhoto({
        photoId: photo.id,
        userId: currentUserId,
        caption: captionDraft,
      });
      if (updated) onPhotoUpdated(updated);
      setEditingPhotoId(null);
      showToast({ type: 'success', title: 'Caption updated' });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Could not update caption',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsSavingCaption(false);
    }
  }

  async function handleDelete(photo: UserPhotoRecord) {
    if (!isOwnProfile || photo.id.startsWith('feed-')) return;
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
    }
  }

  return (
    <div className="space-y-4">
      {/* Photos Header & Controls */}
      <div className="glass-surface rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#1C1014] dark:text-zinc-100">
            {isOwnProfile ? 'Your Photos' : `${profileDisplayName}'s Photos`}
          </h2>
          <p className="text-xs text-[#6B5058] dark:text-zinc-400 tabular-nums">
            {filteredPhotos.length} photo{filteredPhotos.length === 1 ? '' : 's'} shown
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 glass-subtle rounded-xl overflow-x-auto">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'gallery', label: 'Uploaded' },
                { id: 'avatar', label: 'Profile Pics' },
                { id: 'cover', label: 'Covers' },
                { id: 'feed', label: 'Posts' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setSourceFilter(tab.id);
                  setVisibleCount(PHOTO_PAGE_SIZE);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  sourceFilter === tab.id
                    ? 'bg-white/95 dark:bg-zinc-900/95 text-[#881337] dark:text-rose-300 shadow-xs'
                    : 'text-[#5C434B] dark:text-zinc-400 hover:text-[#1C1014] dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setSortOrder((prev) => (prev === 'newest' ? 'oldest' : 'newest'))}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl glass-subtle text-xs font-semibold text-[#4C0519] dark:text-rose-200 cursor-pointer"
          >
            <ArrowUpDown className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{sortOrder === 'newest' ? 'Newest First' : 'Oldest First'}</span>
          </button>

          {isOwnProfile && (
            <button
              type="button"
              onClick={onOpenUpload}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 text-white text-xs font-semibold cursor-pointer"
            >
              <ImagePlus className="w-4 h-4" aria-hidden="true" />
              <span>Upload Photos</span>
            </button>
          )}
        </div>
      </div>

      {/* Photos Grid */}
      {isLoading ? (
        <div className="glass-surface rounded-2xl p-10 text-center text-sm text-[#6B5058] dark:text-zinc-400 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          <span>Loading photos...</span>
        </div>
      ) : visiblePhotos.length === 0 ? (
        <div className="glass-surface rounded-2xl p-10 text-center space-y-3">
          <ImageIcon className="w-9 h-9 mx-auto text-[#8E737B] dark:text-zinc-500" aria-hidden="true" />
          <p className="text-sm font-semibold text-[#1C1014] dark:text-zinc-100">
            No photos to show yet
          </p>
          <p className="text-xs text-[#6B5058] dark:text-zinc-400 max-w-sm mx-auto">
            {isOwnProfile
              ? 'Upload your favorite photos, previous profile pictures, or memories to showcase on your profile.'
              : `${profileDisplayName} has not shared any visible photos in this filter yet.`}
          </p>
          {isOwnProfile && (
            <button
              type="button"
              onClick={onOpenUpload}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#881337] text-white text-xs font-semibold cursor-pointer"
            >
              <ImagePlus className="w-4 h-4" aria-hidden="true" />
              <span>Add Photos</span>
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {visiblePhotos.map((photo, idx) => {
              const rCount = reactionCounts[photo.id] || 0;
              const cCount = commentCounts[photo.id] || 0;
              const isEditingThis = editingPhotoId === photo.id;
              const { Icon: PrivacyIcon } = getPrivacyMeta(photo.privacy);

              return (
                <article
                  key={photo.id}
                  className="group glass-surface rounded-2xl overflow-hidden flex flex-col border border-black/8 dark:border-white/10"
                >
                  <div className="relative aspect-square bg-black/5 dark:bg-white/5 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => onOpenViewer(filteredPhotos, idx)}
                      className="w-full h-full block cursor-zoom-in focus:outline-none"
                    >
                      <img
                        src={photo.thumbnail_url || photo.image_url}
                        alt={photo.caption || `${profileDisplayName}'s photo`}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    </button>

                    <div className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/75 via-black/35 to-transparent text-white flex items-center justify-between text-[11px] pointer-events-none">
                      <span className="font-mono truncate">{formatShortDate(photo.created_at)}</span>
                      <span className="inline-flex items-center gap-2 shrink-0 tabular-nums">
                        <span className="inline-flex items-center gap-0.5">
                          <Heart className="w-3 h-3" aria-hidden="true" />
                          {rCount}
                        </span>
                        <span className="inline-flex items-center gap-0.5">
                          <MessageSquare className="w-3 h-3" aria-hidden="true" />
                          {cCount}
                        </span>
                      </span>
                    </div>

                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/55 backdrop-blur-md text-white text-[10px] font-medium inline-flex items-center gap-1 pointer-events-none">
                      <PrivacyIcon className="w-2.5 h-2.5" aria-hidden="true" />
                      {photo.source === 'avatar'
                        ? 'Profile'
                        : photo.source === 'cover'
                          ? 'Cover'
                          : photo.source === 'feed'
                            ? 'Post'
                            : 'Photo'}
                    </span>
                  </div>

                  <div className="p-2.5 space-y-2 flex-1 flex flex-col justify-between">
                    {isEditingThis && isOwnProfile ? (
                      <div className="space-y-1.5">
                        <input
                          type="text"
                          maxLength={PHOTO_CAPTION_MAX}
                          value={captionDraft}
                          onChange={(e) => setCaptionDraft(e.target.value)}
                          placeholder="Edit caption..."
                          className="w-full px-2.5 py-1.5 text-xs glass-input rounded-lg focus:outline-none focus:border-[#881337]"
                        />
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingPhotoId(null)}
                            className="px-2 py-1 rounded-md glass-subtle text-[11px] font-semibold cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={isSavingCaption}
                            onClick={() => void handleSaveCaption(photo)}
                            className="px-2 py-1 rounded-md bg-[#881337] text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-[#2D141B] dark:text-zinc-200 line-clamp-2 min-h-[2rem]">
                        {photo.caption || (
                          <span className="text-[#8E737B] dark:text-zinc-500">
                            {formatShortDate(photo.created_at)}
                          </span>
                        )}
                      </p>
                    )}

                    {isOwnProfile && !isEditingThis && (
                      <div className="flex items-center justify-between gap-1 pt-1 border-t border-black/[0.05] dark:border-white/[0.06]">
                        <div className="flex items-center gap-1">
                          {!photo.id.startsWith('feed-') && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingPhotoId(photo.id);
                                setCaptionDraft(photo.caption);
                              }}
                              title="Edit caption"
                              className="p-1.5 rounded-lg text-[#5C434B] dark:text-zinc-300 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onSetAsAvatar(photo)}
                            title="Set as profile picture"
                            className="p-1.5 rounded-lg text-[#5C434B] dark:text-zinc-300 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                          >
                            <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onSetAsCover(photo)}
                            title="Set as cover photo"
                            className="p-1.5 rounded-lg text-[#5C434B] dark:text-zinc-300 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                          >
                            <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        {!photo.id.startsWith('feed-') && (
                          <button
                            type="button"
                            onClick={() => void handleDelete(photo)}
                            title="Delete photo"
                            className="p-1.5 rounded-lg text-[#8E737B] hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {filteredPhotos.length > visibleCount && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + PHOTO_PAGE_SIZE)}
                className="px-5 py-2.5 rounded-xl glass-surface hover:bg-white/80 dark:hover:bg-zinc-800/80 text-xs sm:text-sm font-semibold text-[#4C0519] dark:text-rose-200 cursor-pointer"
              >
                Load More Photos ({filteredPhotos.length - visibleCount} remaining)
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ===========================
   Albums Tab Component
   =========================== */

interface ProfileAlbumsTabProps {
  albums: PhotoAlbumRecord[];
  photos: UserPhotoRecord[];
  isLoading: boolean;
  isOwnProfile: boolean;
  currentUserId: string;
  profileDisplayName: string;
  onAlbumCreated: (album: PhotoAlbumRecord) => void;
  onAlbumUpdated: (album: PhotoAlbumRecord) => void;
  onAlbumDeleted: (albumId: string) => void;
  onPhotoUpdated: (photo: UserPhotoRecord) => void;
  onOpenUploadForAlbum: (albumId: string) => void;
  onOpenViewer: (albumPhotos: UserPhotoRecord[], index: number) => void;
}

export function ProfileAlbumsTab({
  albums,
  photos,
  isLoading,
  isOwnProfile,
  currentUserId,
  profileDisplayName,
  onAlbumCreated,
  onAlbumUpdated,
  onAlbumDeleted,
  onPhotoUpdated,
  onOpenUploadForAlbum,
  onOpenViewer,
}: ProfileAlbumsTabProps) {
  const { showToast } = useToast();
  const [selectedAlbumId, setSelectedAlbumId] = useState<string | null>(null);

  // Create / Edit Album Modal
  const [albumModalMode, setAlbumModalMode] = useState<'create' | 'edit' | null>(null);
  const [albumNameDraft, setAlbumNameDraft] = useState('');
  const [albumDescDraft, setAlbumDescDraft] = useState('');
  const [albumPrivacyDraft, setAlbumPrivacyDraft] = useState<PhotoPrivacy>('public');
  const [isSavingAlbum, setIsSavingAlbum] = useState(false);

  // Add existing photos to album modal
  const [isAddExistingOpen, setIsAddExistingOpen] = useState(false);
  const [busyPhotoId, setBusyPhotoId] = useState<string | null>(null);

  const selectedAlbum = useMemo(
    () => albums.find((a) => a.id === selectedAlbumId) ?? null,
    [albums, selectedAlbumId],
  );

  const photosByAlbumId = useMemo(() => {
    const map: Record<string, UserPhotoRecord[]> = {};
    for (const p of photos) {
      if (!p.album_id) continue;
      if (!map[p.album_id]) map[p.album_id] = [];
      map[p.album_id].push(p);
    }
    return map;
  }, [photos]);

  function getAlbumCoverUrl(album: PhotoAlbumRecord): string {
    const albumPhotos = photosByAlbumId[album.id] ?? [];
    if (album.cover_photo_id) {
      const found = photos.find((p) => p.id === album.cover_photo_id);
      if (found) return found.thumbnail_url || found.image_url;
    }
    return albumPhotos[0]?.thumbnail_url || albumPhotos[0]?.image_url || '';
  }

  function openCreateAlbum() {
    setAlbumNameDraft('');
    setAlbumDescDraft('');
    setAlbumPrivacyDraft('public');
    setAlbumModalMode('create');
  }

  function openEditAlbum(album: PhotoAlbumRecord) {
    setAlbumNameDraft(album.name);
    setAlbumDescDraft(album.description);
    setAlbumPrivacyDraft(album.privacy);
    setAlbumModalMode('edit');
  }

  async function handleSaveAlbumModal(e: React.FormEvent) {
    e.preventDefault();
    if (!albumNameDraft.trim() || isSavingAlbum) return;
    setIsSavingAlbum(true);
    try {
      if (albumModalMode === 'create') {
        const created = await createPhotoAlbum({
          userId: currentUserId,
          name: albumNameDraft,
          description: albumDescDraft,
          privacy: albumPrivacyDraft,
        });
        onAlbumCreated(created);
        setSelectedAlbumId(created.id);
        showToast({ type: 'success', title: `Album "${created.name}" created` });
      } else if (albumModalMode === 'edit' && selectedAlbum) {
        const updated = await updatePhotoAlbum({
          albumId: selectedAlbum.id,
          userId: currentUserId,
          name: albumNameDraft,
          description: albumDescDraft,
          privacy: albumPrivacyDraft,
        });
        if (updated) onAlbumUpdated(updated);
        showToast({ type: 'success', title: 'Album updated' });
      }
      setAlbumModalMode(null);
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Could not save album',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsSavingAlbum(false);
    }
  }

  async function handleDeleteAlbum(album: PhotoAlbumRecord) {
    if (!isOwnProfile) return;
    try {
      await deletePhotoAlbum(album.id, currentUserId);
      onAlbumDeleted(album.id);
      if (selectedAlbumId === album.id) setSelectedAlbumId(null);
      showToast({ type: 'info', title: `Deleted "${album.name}"` });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Could not delete album',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  }

  async function handleAssignPhotoAlbum(photo: UserPhotoRecord, targetAlbumId: string | null) {
    if (!isOwnProfile || photo.id.startsWith('feed-') || busyPhotoId) return;
    setBusyPhotoId(photo.id);
    try {
      const updated = await updateUserPhoto({
        photoId: photo.id,
        userId: currentUserId,
        albumId: targetAlbumId,
      });
      if (updated) onPhotoUpdated(updated);
      showToast({
        type: 'success',
        title: targetAlbumId ? 'Photo added to album' : 'Photo removed from album',
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Could not update album photo',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setBusyPhotoId(null);
    }
  }

  async function handleSetAlbumCover(album: PhotoAlbumRecord, photo: UserPhotoRecord) {
    if (!isOwnProfile) return;
    try {
      const updated = await updatePhotoAlbum({
        albumId: album.id,
        userId: currentUserId,
        coverPhotoId: photo.id,
      });
      if (updated) onAlbumUpdated(updated);
      showToast({ type: 'success', title: 'Album cover updated' });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Could not set album cover',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  }

  const albumDetailPhotos = selectedAlbum ? (photosByAlbumId[selectedAlbum.id] ?? []) : [];
  const availablePhotosToAdd = useMemo(
    () =>
      selectedAlbum
        ? photos.filter((p) => !p.id.startsWith('feed-') && p.album_id !== selectedAlbum.id)
        : [],
    [photos, selectedAlbum],
  );

  return (
    <div className="space-y-4">
      {!selectedAlbum ? (
        <>
          {/* Albums Overview Header */}
          <div className="glass-surface rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-[#1C1014] dark:text-zinc-100">
                {isOwnProfile ? 'Photo Albums' : `${profileDisplayName}'s Albums`}
              </h2>
              <p className="text-xs text-[#6B5058] dark:text-zinc-400 tabular-nums">
                {albums.length} album{albums.length === 1 ? '' : 's'}
              </p>
            </div>

            {isOwnProfile && (
              <button
                type="button"
                onClick={openCreateAlbum}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 text-white text-xs font-semibold cursor-pointer"
              >
                <FolderPlus className="w-4 h-4" aria-hidden="true" />
                <span>Create Album</span>
              </button>
            )}
          </div>

          {isLoading ? (
            <div className="glass-surface rounded-2xl p-10 text-center text-sm text-[#6B5058] dark:text-zinc-400 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>Loading albums...</span>
            </div>
          ) : albums.length === 0 ? (
            <div className="glass-surface rounded-2xl p-10 text-center space-y-3">
              <FolderOpen className="w-9 h-9 mx-auto text-[#8E737B] dark:text-zinc-500" aria-hidden="true" />
              <p className="text-sm font-semibold text-[#1C1014] dark:text-zinc-100">
                No albums yet
              </p>
              <p className="text-xs text-[#6B5058] dark:text-zinc-400 max-w-sm mx-auto">
                {isOwnProfile
                  ? 'Group your favorite moments into public, friends-only, or private albums.'
                  : `${profileDisplayName} has not created any visible albums yet.`}
              </p>
              {isOwnProfile && (
                <button
                  type="button"
                  onClick={openCreateAlbum}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#881337] text-white text-xs font-semibold cursor-pointer"
                >
                  <FolderPlus className="w-4 h-4" aria-hidden="true" />
                  <span>Create First Album</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {albums.map((album) => {
                const count = (photosByAlbumId[album.id] ?? []).length;
                const coverUrl = getAlbumCoverUrl(album);
                const { Icon: PrivacyIcon, label: privacyLabel } = getPrivacyMeta(album.privacy);

                return (
                  <article
                    key={album.id}
                    className="group glass-surface rounded-2xl overflow-hidden border border-black/8 dark:border-white/10 flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedAlbumId(album.id)}
                      className="relative aspect-[16/10] w-full bg-gradient-to-br from-[#4C0519]/90 via-[#881337]/75 to-[#1C1014] overflow-hidden cursor-pointer text-left"
                    >
                      {coverUrl ? (
                        <img
                          src={coverUrl}
                          alt={album.name}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-white/70">
                          <ImageIcon className="w-10 h-10" aria-hidden="true" />
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20" />
                      <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/55 backdrop-blur-md text-white text-[10px] font-medium inline-flex items-center gap-1">
                        <PrivacyIcon className="w-3 h-3" aria-hidden="true" />
                        <span>{privacyLabel}</span>
                      </span>
                      <span className="absolute bottom-2.5 left-3 text-xs font-mono font-semibold text-white tabular-nums">
                        {count} photo{count === 1 ? '' : 's'}
                      </span>
                    </button>

                    <div className="p-3.5 space-y-1.5 flex-1 flex flex-col justify-between">
                      <div>
                        <button
                          type="button"
                          onClick={() => setSelectedAlbumId(album.id)}
                          className="text-sm font-bold text-[#1C1014] dark:text-zinc-100 hover:text-[#881337] dark:hover:text-rose-300 text-left truncate block w-full cursor-pointer"
                        >
                          {album.name}
                        </button>
                        {album.description && (
                          <p className="text-xs text-[#5C434B] dark:text-zinc-400 line-clamp-2 mt-0.5">
                            {album.description}
                          </p>
                        )}
                      </div>

                      <div className="pt-2 border-t border-black/[0.05] dark:border-white/[0.06] flex items-center justify-between text-[11px] text-[#6B5058] dark:text-zinc-400">
                        <span className="font-mono">{formatShortDate(album.created_at)}</span>
                        {isOwnProfile && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedAlbumId(album.id);
                                openEditAlbum(album);
                              }}
                              className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                              title="Edit album"
                            >
                              <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteAlbum(album)}
                              className="p-1.5 rounded-lg text-[#8E737B] hover:text-red-600 cursor-pointer"
                              title="Delete album"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* ======================== ALBUM DETAIL VIEW ======================== */
        <div className="space-y-4">
          <div className="glass-surface rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setSelectedAlbumId(null)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl glass-subtle text-xs font-semibold text-[#4C0519] dark:text-rose-200 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>All Albums</span>
              </button>

              {isOwnProfile && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenUploadForAlbum(selectedAlbum.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] text-white text-xs font-semibold cursor-pointer"
                  >
                    <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Upload to Album</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsAddExistingOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl glass-subtle text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add Existing Photos</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditAlbum(selectedAlbum)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl glass-subtle text-xs font-semibold cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Edit Album</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteAlbum(selectedAlbum)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-500/12 text-red-700 dark:text-red-300 text-xs font-semibold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                </div>
              )}
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-serif text-xl font-bold text-[#1C1014] dark:text-zinc-100">
                  {selectedAlbum.name}
                </h2>
                {(() => {
                  const { Icon, label } = getPrivacyMeta(selectedAlbum.privacy);
                  return (
                    <span className="inline-flex items-center gap-1 text-xs font-mono text-[#6B5058] dark:text-zinc-400">
                      <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{label}</span>
                    </span>
                  );
                })()}
              </div>
              {selectedAlbum.description && (
                <p className="text-sm text-[#5C434B] dark:text-zinc-300 mt-1">
                  {selectedAlbum.description}
                </p>
              )}
              <p className="text-xs font-mono text-[#6B5058] dark:text-zinc-400 mt-1 tabular-nums">
                {albumDetailPhotos.length} photo{albumDetailPhotos.length === 1 ? '' : 's'} · Created{' '}
                {formatShortDate(selectedAlbum.created_at)}
              </p>
            </div>
          </div>

          {albumDetailPhotos.length === 0 ? (
            <div className="glass-surface rounded-2xl p-10 text-center space-y-3">
              <ImageIcon className="w-8 h-8 mx-auto text-[#8E737B]" aria-hidden="true" />
              <p className="text-sm font-semibold">This album has no photos yet.</p>
              {isOwnProfile && (
                <button
                  type="button"
                  onClick={() => onOpenUploadForAlbum(selectedAlbum.id)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#881337] text-white text-xs font-semibold cursor-pointer"
                >
                  <ImagePlus className="w-4 h-4" aria-hidden="true" />
                  <span>Upload Photos Now</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {albumDetailPhotos.map((photo, idx) => {
                const isCover = selectedAlbum.cover_photo_id === photo.id;
                return (
                  <article
                    key={photo.id}
                    className="group glass-surface rounded-2xl overflow-hidden border border-black/8 dark:border-white/10"
                  >
                    <div className="relative aspect-square overflow-hidden bg-black/5">
                      <button
                        type="button"
                        onClick={() => onOpenViewer(albumDetailPhotos, idx)}
                        className="w-full h-full block cursor-zoom-in"
                      >
                        <img
                          src={photo.thumbnail_url || photo.image_url}
                          alt={photo.caption || selectedAlbum.name}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                        />
                      </button>
                      {isCover && (
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-[#881337] text-white text-[10px] font-semibold">
                          Album Cover
                        </span>
                      )}
                    </div>
                    {isOwnProfile && (
                      <div className="p-2 flex items-center justify-between gap-1 text-[11px]">
                        <button
                          type="button"
                          onClick={() => void handleSetAlbumCover(selectedAlbum, photo)}
                          disabled={isCover}
                          className="px-2 py-1 rounded-lg glass-subtle font-semibold text-[#4C0519] dark:text-rose-200 cursor-pointer disabled:opacity-50"
                        >
                          {isCover ? 'Cover' : 'Set Cover'}
                        </button>
                        <button
                          type="button"
                          disabled={busyPhotoId === photo.id}
                          onClick={() => void handleAssignPhotoAlbum(photo, null)}
                          className="px-2 py-1 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-500/10 font-semibold cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Album Modal */}
      {albumModalMode && isOwnProfile && (
        <div
          onClick={() => {
            if (!isSavingAlbum) setAlbumModalMode(null);
          }}
          className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-md flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={albumModalMode === 'create' ? 'Create album' : 'Edit album'}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveAlbumModal}
            className="w-full max-w-md glass-modal rounded-3xl overflow-hidden shadow-2xl border border-white/25 dark:border-white/15"
          >
            <div className="px-5 py-4 border-b border-black/[0.06] dark:border-white/[0.08] glass-bar flex items-center justify-between">
              <h3 className="font-serif text-lg font-bold text-[#1C1014] dark:text-zinc-100">
                {albumModalMode === 'create' ? 'Create Photo Album' : 'Edit Album Details'}
              </h3>
              <button
                type="button"
                onClick={() => setAlbumModalMode(null)}
                aria-label="Close album modal"
                className="p-2 rounded-xl text-[#5C434B] dark:text-zinc-300 hover:bg-black/5 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#5C434B] dark:text-zinc-300 mb-1">
                  Album Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={ALBUM_NAME_MAX}
                  value={albumNameDraft}
                  onChange={(e) => setAlbumNameDraft(e.target.value)}
                  placeholder="e.g. Campus Memories 2026"
                  className="w-full px-3.5 py-2.5 text-sm glass-input rounded-xl focus:outline-none focus:border-[#881337]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#5C434B] dark:text-zinc-300 mb-1">
                  Description ({albumDescDraft.length}/{ALBUM_DESC_MAX})
                </label>
                <textarea
                  rows={3}
                  maxLength={ALBUM_DESC_MAX}
                  value={albumDescDraft}
                  onChange={(e) => setAlbumDescDraft(e.target.value)}
                  placeholder="What is this album about?"
                  className="w-full px-3.5 py-2 text-sm glass-input rounded-xl focus:outline-none focus:border-[#881337] resize-none"
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-[#5C434B] dark:text-zinc-300 mb-1.5">
                  Album Privacy
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'public', label: 'Public', icon: Globe2 },
                      { id: 'friends', label: 'Friends', icon: Users },
                      { id: 'only_me', label: 'Only Me', icon: Lock },
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setAlbumPrivacyDraft(opt.id)}
                        className={`py-2 px-2 rounded-xl text-xs font-semibold border inline-flex items-center justify-center gap-1 cursor-pointer ${
                          albumPrivacyDraft === opt.id
                            ? 'border-[#881337] dark:border-rose-400 bg-[#881337]/12 dark:bg-rose-500/20 text-[#4C0519] dark:text-rose-200'
                            : 'glass-subtle text-[#5C434B] dark:text-zinc-300'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setAlbumModalMode(null)}
                  className="px-4 py-2 rounded-xl glass-subtle text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!albumNameDraft.trim() || isSavingAlbum}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] text-white text-xs font-semibold cursor-pointer disabled:opacity-55"
                >
                  {isSavingAlbum ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{albumModalMode === 'create' ? 'Create Album' : 'Save Changes'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Add Existing Photos to Album Picker Modal */}
      {isAddExistingOpen && selectedAlbum && isOwnProfile && (
        <div
          onClick={() => setIsAddExistingOpen(false)}
          className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-md flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Add existing photos to album"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl glass-modal rounded-3xl overflow-hidden shadow-2xl border border-white/25 dark:border-white/15"
          >
            <div className="px-5 py-4 border-b border-black/[0.06] dark:border-white/[0.08] glass-bar flex items-center justify-between">
              <h3 className="font-serif text-lg font-bold text-[#1C1014] dark:text-zinc-100">
                Add Photos to &ldquo;{selectedAlbum.name}&rdquo;
              </h3>
              <button
                type="button"
                onClick={() => setIsAddExistingOpen(false)}
                className="p-2 rounded-xl text-[#5C434B] dark:text-zinc-300 hover:bg-black/5 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="p-5 max-h-[65vh] overflow-y-auto">
              {availablePhotosToAdd.length === 0 ? (
                <p className="text-sm text-center text-[#6B5058] dark:text-zinc-400 py-8">
                  All of your uploaded photos are already in this album, or upload new photos directly.
                </p>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                  {availablePhotosToAdd.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      disabled={busyPhotoId === p.id}
                      onClick={() => void handleAssignPhotoAlbum(p, selectedAlbum.id)}
                      className="group relative aspect-square rounded-xl overflow-hidden border border-black/10 dark:border-white/10 cursor-pointer"
                    >
                      <img
                        src={p.thumbnail_url || p.image_url}
                        alt={p.caption || 'Photo'}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                      <span className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-semibold gap-1">
                        <Plus className="w-4 h-4" aria-hidden="true" />
                        Add
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
