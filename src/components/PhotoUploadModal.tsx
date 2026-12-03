import {
  Check,
  FolderPlus,
  Globe2,
  ImagePlus,
  Loader2,
  Lock,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { validatePhotoUploadFile } from '../lib/imageProcessing';
import { createPhotoAlbum, uploadAndCreateUserPhoto } from '../services/photosService';
import {
  ALBUM_NAME_MAX,
  PHOTO_CAPTION_MAX,
  type PhotoAlbumRecord,
  type PhotoPrivacy,
  type UserPhotoRecord,
} from '../types/photos';
import { useToast } from './ToastProvider';

interface PhotoUploadModalProps {
  isOpen: boolean;
  userId: string;
  albums: PhotoAlbumRecord[];
  defaultAlbumId?: string | null;
  onClose: () => void;
  onUploaded: (createdPhotos: UserPhotoRecord[]) => void;
  onAlbumCreated: (album: PhotoAlbumRecord) => void;
}

interface StagedUploadItem {
  localId: string;
  file: File;
  previewUrl: string;
  caption: string;
  progress: number;
  status: 'queued' | 'uploading' | 'done' | 'cancelled' | 'error';
  errorMessage?: string;
}

function makeLocalId(): string {
  return `up-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function PhotoUploadModal({
  isOpen,
  userId,
  albums,
  defaultAlbumId = null,
  onClose,
  onUploaded,
  onAlbumCreated,
}: PhotoUploadModalProps) {
  const { showToast } = useToast();
  const [items, setItems] = useState<StagedUploadItem[]>([]);
  const [selectedAlbumId, setSelectedAlbumId] = useState<string>(defaultAlbumId ?? '');
  const [privacy, setPrivacy] = useState<PhotoPrivacy>('public');
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Quick inline album creation
  const [isCreatingAlbum, setIsCreatingAlbum] = useState(false);
  const [newAlbumName, setNewAlbumName] = useState('');
  const [isSavingAlbum, setIsSavingAlbum] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortControllersRef = useRef<Record<string, AbortController>>({});
  const itemsRef = useRef<StagedUploadItem[]>([]);
  itemsRef.current = items;

  useEffect(() => {
    if (isOpen) {
      setSelectedAlbumId(defaultAlbumId ?? '');
      setValidationError(null);
      setIsCreatingAlbum(false);
      setNewAlbumName('');
    } else {
      for (const item of itemsRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
      setItems([]);
      setIsUploading(false);
    }
  }, [isOpen, defaultAlbumId]);

  useEffect(() => {
    return () => {
      for (const item of itemsRef.current) {
        URL.revokeObjectURL(item.previewUrl);
      }
      for (const controller of Object.values(abortControllersRef.current)) {
        controller.abort();
      }
    };
  }, []);

  if (!isOpen) return null;

  function addFiles(fileList: FileList | File[]) {
    setValidationError(null);
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const accepted: StagedUploadItem[] = [];
    const errors: string[] = [];

    for (const file of incoming) {
      const check = validatePhotoUploadFile(file, false);
      if ('error' in check) {
        errors.push(check.error);
        continue;
      }
      accepted.push({
        localId: makeLocalId(),
        file,
        previewUrl: URL.createObjectURL(file),
        caption: '',
        progress: 0,
        status: 'queued',
      });
    }

    if (errors.length > 0) {
      setValidationError(errors[0]);
    }
    if (accepted.length > 0) {
      setItems((prev) => [...prev, ...accepted].slice(0, 24));
    }
  }

  function removeItem(localId: string) {
    const controller = abortControllersRef.current[localId];
    if (controller) {
      controller.abort();
      delete abortControllersRef.current[localId];
    }
    setItems((prev) => {
      const found = prev.find((i) => i.localId === localId);
      if (found) URL.revokeObjectURL(found.previewUrl);
      return prev.filter((i) => i.localId !== localId);
    });
  }

  function cancelSingleUpload(localId: string) {
    const controller = abortControllersRef.current[localId];
    if (controller) {
      controller.abort();
      delete abortControllersRef.current[localId];
    }
    setItems((prev) =>
      prev.map((i) => (i.localId === localId ? { ...i, status: 'cancelled' } : i)),
    );
  }

  function cancelAllUploads() {
    for (const controller of Object.values(abortControllersRef.current)) {
      controller.abort();
    }
    abortControllersRef.current = {};
    setIsUploading(false);
    setItems((prev) =>
      prev.map((i) => (i.status === 'uploading' || i.status === 'queued' ? { ...i, status: 'cancelled' } : i)),
    );
  }

  async function handleQuickCreateAlbum() {
    const clean = newAlbumName.trim().slice(0, ALBUM_NAME_MAX);
    if (!clean || isSavingAlbum) return;
    setIsSavingAlbum(true);
    try {
      const created = await createPhotoAlbum({
        userId,
        name: clean,
        privacy,
      });
      onAlbumCreated(created);
      setSelectedAlbumId(created.id);
      setIsCreatingAlbum(false);
      setNewAlbumName('');
      showToast({ type: 'success', title: `Album "${created.name}" created` });
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Could not create album.');
    } finally {
      setIsSavingAlbum(false);
    }
  }

  async function handleStartUpload() {
    const queued = items.filter((i) => i.status === 'queued' || i.status === 'error');
    if (queued.length === 0 || isUploading) return;

    setIsUploading(true);
    setValidationError(null);
    const createdRecords: UserPhotoRecord[] = [];

    for (const item of queued) {
      const controller = new AbortController();
      abortControllersRef.current[item.localId] = controller;

      setItems((prev) =>
        prev.map((p) =>
          p.localId === item.localId
            ? { ...p, status: 'uploading', progress: 5, errorMessage: undefined }
            : p,
        ),
      );

      try {
        const created = await uploadAndCreateUserPhoto({
          userId,
          file: item.file,
          caption: item.caption,
          albumId: selectedAlbumId || null,
          privacy,
          source: 'gallery',
          signal: controller.signal,
          onProgress: (pct) => {
            setItems((prev) =>
              prev.map((p) => (p.localId === item.localId ? { ...p, progress: pct } : p)),
            );
          },
        });
        createdRecords.push(created);
        setItems((prev) =>
          prev.map((p) =>
            p.localId === item.localId ? { ...p, status: 'done', progress: 100 } : p,
          ),
        );
      } catch (err) {
        const isAbort = err instanceof DOMException && err.name === 'AbortError';
        setItems((prev) =>
          prev.map((p) =>
            p.localId === item.localId
              ? {
                  ...p,
                  status: isAbort ? 'cancelled' : 'error',
                  errorMessage: isAbort
                    ? 'Cancelled'
                    : err instanceof Error
                      ? err.message
                      : 'Upload failed',
                }
              : p,
          ),
        );
      } finally {
        delete abortControllersRef.current[item.localId];
      }
    }

    setIsUploading(false);

    if (createdRecords.length > 0) {
      onUploaded(createdRecords);
      showToast({
        type: 'success',
        title:
          createdRecords.length === 1
            ? 'Photo uploaded'
            : `${createdRecords.length} photos uploaded`,
      });
      // Close automatically if everything succeeded cleanly
      const anyFailed = itemsRef.current.some(
        (i) => i.status === 'error' || i.status === 'cancelled',
      );
      if (!anyFailed) {
        onClose();
      }
    }
  }

  const readyCount = items.filter((i) => i.status === 'queued' || i.status === 'error').length;

  return (
    <div
      onClick={() => {
        if (!isUploading) onClose();
      }}
      className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Upload photos"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl glass-modal rounded-3xl overflow-hidden my-auto shadow-2xl border border-white/25 dark:border-white/15"
      >
        <div className="px-5 py-4 border-b border-black/[0.06] dark:border-white/[0.08] glass-bar flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ImagePlus className="w-5 h-5 text-[#881337] dark:text-rose-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="font-serif text-lg font-bold text-[#1C1014] dark:text-zinc-100 truncate">
                Upload Photos
              </h2>
              <p className="text-xs text-[#5C434B] dark:text-zinc-400">
                Single or multiple JPG, JPEG, PNG, or WEBP photos (up to 15 MB each)
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isUploading}
            onClick={onClose}
            aria-label="Close upload dialog"
            className="p-2 rounded-xl text-[#5C434B] dark:text-zinc-300 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          {/* Drag-and-Drop Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingOver(true);
            }}
            onDragLeave={() => setIsDraggingOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDraggingOver(false);
              if (!isUploading && e.dataTransfer.files?.length) {
                addFiles(e.dataTransfer.files);
              }
            }}
            onClick={() => {
              if (!isUploading) fileInputRef.current?.click();
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (!isUploading && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`rounded-2xl border-2 border-dashed p-6 text-center transition-all cursor-pointer ${
              isDraggingOver
                ? 'border-[#881337] dark:border-rose-400 bg-[#881337]/10 dark:bg-rose-500/15'
                : 'border-[#DEC7CE] dark:border-white/15 glass-subtle hover:border-[#881337] dark:hover:border-rose-400'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) addFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <Upload className="w-7 h-7 mx-auto text-[#881337] dark:text-rose-400 mb-2" aria-hidden="true" />
            <p className="text-sm font-semibold text-[#1C1014] dark:text-zinc-100">
              Drag &amp; drop photos here, or click to select
            </p>
            <p className="text-xs text-[#6B5058] dark:text-zinc-400 mt-1">
              Thumbnails are automatically generated for fast gallery browsing.
            </p>
          </div>

          {/* Album & Privacy Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="upload-album-select"
                  className="text-xs font-semibold text-[#5C434B] dark:text-zinc-300"
                >
                  Album
                </label>
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={() => setIsCreatingAlbum((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#881337] dark:text-rose-300 hover:underline cursor-pointer"
                >
                  <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isCreatingAlbum ? 'Cancel' : 'New Album'}</span>
                </button>
              </div>

              {isCreatingAlbum ? (
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    maxLength={ALBUM_NAME_MAX}
                    value={newAlbumName}
                    onChange={(e) => setNewAlbumName(e.target.value)}
                    placeholder="Album name..."
                    className="flex-1 px-3 py-2 text-xs glass-input rounded-xl text-[#1C1014] dark:text-zinc-100 focus:outline-none focus:border-[#881337]"
                  />
                  <button
                    type="button"
                    disabled={!newAlbumName.trim() || isSavingAlbum}
                    onClick={() => void handleQuickCreateAlbum()}
                    className="px-3 py-2 rounded-xl bg-[#881337] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {isSavingAlbum ? 'Adding...' : 'Create'}
                  </button>
                </div>
              ) : (
                <select
                  id="upload-album-select"
                  disabled={isUploading}
                  value={selectedAlbumId}
                  onChange={(e) => setSelectedAlbumId(e.target.value)}
                  className="w-full px-3 py-2 text-xs sm:text-sm glass-input rounded-xl text-[#1C1014] dark:text-zinc-100 focus:outline-none focus:border-[#881337]"
                >
                  <option value="">No Album (General Photos)</option>
                  {albums.map((alb) => (
                    <option key={alb.id} value={alb.id}>
                      {alb.name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-[#5C434B] dark:text-zinc-300">
                Privacy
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
                  const active = privacy === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isUploading}
                      onClick={() => setPrivacy(opt.id)}
                      className={`py-2 px-2 rounded-xl text-xs font-semibold border inline-flex items-center justify-center gap-1 cursor-pointer transition-colors ${
                        active
                          ? 'border-[#881337] dark:border-rose-400 bg-[#881337]/12 dark:bg-rose-500/20 text-[#4C0519] dark:text-rose-200'
                          : 'glass-subtle text-[#5C434B] dark:text-zinc-300'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {validationError && (
            <p
              role="alert"
              className="text-xs text-red-700 dark:text-red-300 bg-red-500/10 border border-red-400/25 rounded-xl px-3.5 py-2.5"
            >
              {validationError}
            </p>
          )}

          {/* Staged Photo Previews with Per-File Caption & Progress */}
          {items.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {items.map((item) => (
                <div
                  key={item.localId}
                  className="p-3 rounded-2xl glass-subtle border border-black/8 dark:border-white/10 space-y-2.5"
                >
                  <div className="flex gap-3">
                    <div className="relative w-20 h-20 rounded-xl overflow-hidden bg-zinc-900 shrink-0">
                      <img
                        src={item.previewUrl}
                        alt={item.file.name}
                        className="w-full h-full object-cover"
                      />
                      {item.status === 'done' && (
                        <span className="absolute inset-0 bg-emerald-950/60 flex items-center justify-center text-emerald-300">
                          <Check className="w-5 h-5" aria-hidden="true" />
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-semibold text-[#1C1014] dark:text-zinc-100 truncate">
                          {item.file.name}
                        </p>
                        {item.status === 'uploading' ? (
                          <button
                            type="button"
                            onClick={() => cancelSingleUpload(item.localId)}
                            className="text-[11px] font-semibold text-red-600 dark:text-red-400 hover:underline shrink-0 cursor-pointer"
                          >
                            Cancel
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => removeItem(item.localId)}
                            aria-label={`Remove ${item.file.name}`}
                            className="p-1 text-[#8E737B] hover:text-red-600 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>

                      <input
                        type="text"
                        disabled={item.status === 'uploading' || item.status === 'done'}
                        maxLength={PHOTO_CAPTION_MAX}
                        value={item.caption}
                        onChange={(e) => {
                          const val = e.target.value;
                          setItems((prev) =>
                            prev.map((p) =>
                              p.localId === item.localId ? { ...p, caption: val } : p,
                            ),
                          );
                        }}
                        placeholder="Add a caption..."
                        className="w-full px-2.5 py-1.5 text-xs glass-input rounded-lg text-[#1C1014] dark:text-zinc-100 focus:outline-none focus:border-[#881337]"
                      />

                      {item.status === 'uploading' && (
                        <div className="space-y-1">
                          <div className="h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#881337] transition-all duration-150"
                              style={{ width: `${item.progress}%` }}
                            />
                          </div>
                          <p className="text-[10px] font-mono text-[#6B5058] dark:text-zinc-400 tabular-nums">
                            Uploading {item.progress}%
                          </p>
                        </div>
                      )}

                      {item.status === 'error' && item.errorMessage && (
                        <p className="text-[11px] text-red-600 dark:text-red-400">
                          {item.errorMessage}
                        </p>
                      )}
                      {item.status === 'cancelled' && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-300">
                          Upload cancelled
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Footer Actions */}
          <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-mono text-[#6B5058] dark:text-zinc-400 tabular-nums">
              {items.length} photo{items.length === 1 ? '' : 's'} selected
            </span>

            <div className="flex items-center gap-2">
              {isUploading ? (
                <button
                  type="button"
                  onClick={cancelAllUploads}
                  className="px-4 py-2 min-h-[40px] rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Cancel All
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 min-h-[40px] rounded-xl glass-subtle text-xs font-semibold text-[#5C434B] dark:text-zinc-300 cursor-pointer"
                >
                  Close
                </button>
              )}

              <button
                type="button"
                disabled={readyCount === 0 || isUploading}
                onClick={() => void handleStartUpload()}
                className="inline-flex items-center gap-1.5 px-5 py-2 min-h-[40px] rounded-xl bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 text-white text-xs font-semibold cursor-pointer disabled:opacity-55"
              >
                {isUploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>
                  {isUploading
                    ? 'Uploading...'
                    : `Upload ${readyCount > 0 ? readyCount : ''} Photo${readyCount === 1 ? '' : 's'}`}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
