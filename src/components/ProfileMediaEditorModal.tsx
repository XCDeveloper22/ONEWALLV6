import type { User } from '@supabase/supabase-js';
import {
  Camera,
  Check,
  Copy,
  Database,
  Image as ImageIcon,
  Link2,
  Loader2,
  Move,
  RotateCcw,
  Trash2,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  formatCoverPosition,
  parseCoverPosition,
  renderCroppedAvatarFile,
  validatePhotoUploadFile,
} from '../lib/imageProcessing';
import {
  ensurePermanentPublicProfileMediaUrl,
  PHOTOS_ALBUMS_SETUP_SQL,
  uploadAndCreateUserPhoto,
  upsertProfileMediaRecord,
} from '../services/photosService';
import { PROFILE_MEDIA_SETUP_SQL, updateOwnProfileMedia } from '../services/socialService';
import type { UserPhotoRecord } from '../types/photos';
import type { BannerTone, UserProfileRecord } from '../types/social';
import { useToast } from './ToastProvider';

interface ProfileMediaEditorModalProps {
  mode: 'avatar' | 'cover' | null;
  user: User;
  isOwner: boolean;
  isVerified: boolean;
  currentProfile: {
    display_name: string;
    username: string;
    bio: string;
    location: string;
    avatar_url: string;
    cover_url: string;
    cover_position: string;
    banner_tone: BannerTone;
    name_changed_at?: string | null;
  };
  existingPhotos: UserPhotoRecord[];
  onClose: () => void;
  onSaved: (input: {
    profile: UserProfileRecord;
    updatedUser: User | null;
    coverPosition: string;
  }) => void;
  onPhotoAdded?: (photo: UserPhotoRecord) => void;
  onServiceError?: (err: unknown) => void;
}

const BANNER_GRADIENTS: Record<BannerTone, string> = {
  maroon: 'from-[#4C0519] via-[#7F1D1D] to-[#9F1239]',
  rosewood: 'from-[#3B0A18] via-[#6D102A] to-[#BE123C]',
  obsidian: 'from-[#1C1014] via-[#4C0519] to-[#2D141B]',
  crimson: 'from-[#580B1F] via-[#9F1239] to-[#E11D48]',
};

const BANNER_LABELS: Record<BannerTone, string> = {
  maroon: 'Royal Maroon',
  rosewood: 'Rosewood',
  obsidian: 'Obsidian',
  crimson: 'Crimson',
};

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

export function ProfileMediaEditorModal({
  mode,
  user,
  isOwner,
  isVerified,
  currentProfile,
  existingPhotos,
  onClose,
  onSaved,
  onPhotoAdded,
  onServiceError,
}: ProfileMediaEditorModalProps) {
  const { showToast } = useToast();
  const [sourceTab, setSourceTab] = useState<'upload' | 'photos' | 'url'>('upload');
  const [mediaUrlInput, setMediaUrlInput] = useState('');
  const [bannerTone, setBannerTone] = useState<BannerTone>(currentProfile.banner_tone);
  const [stagedFile, setStagedFile] = useState<File | null>(null);
  const [stagedPreviewUrl, setStagedPreviewUrl] = useState<string | null>(null);
  const [selectedPhotoStoragePath, setSelectedPhotoStoragePath] = useState('');
  const [previewFailed, setPreviewFailed] = useState(false);

  // Avatar crop state
  const [avatarZoom, setAvatarZoom] = useState(1);
  const [avatarOffsetX, setAvatarOffsetX] = useState(0);
  const [avatarOffsetY, setAvatarOffsetY] = useState(0);

  // Cover drag-to-position state
  const initialPos = parseCoverPosition(currentProfile.cover_position);
  const [coverPosX, setCoverPosX] = useState(initialPos.x);
  const [coverPosY, setCoverPosY] = useState(initialPos.y);

  const [isSaving, setIsSaving] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [showSql, setShowSql] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragCoverRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    width: number;
    height: number;
  } | null>(null);
  const dragAvatarRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  useEffect(() => {
    if (!mode) return;
    setSourceTab('upload');
    setErrorText(null);
    setShowSql(false);
    setCopiedSql(false);
    setStagedFile(null);
    setStagedPreviewUrl(null);
    setSelectedPhotoStoragePath('');
    setPreviewFailed(false);
    setAvatarZoom(1);
    setAvatarOffsetX(0);
    setAvatarOffsetY(0);
    setBannerTone(currentProfile.banner_tone);
    const pos = parseCoverPosition(currentProfile.cover_position);
    setCoverPosX(pos.x);
    setCoverPosY(pos.y);
    setMediaUrlInput(mode === 'avatar' ? currentProfile.avatar_url : currentProfile.cover_url);
  }, [mode, currentProfile.avatar_url, currentProfile.cover_url, currentProfile.cover_position, currentProfile.banner_tone]);

  useEffect(() => {
    return () => {
      if (stagedPreviewUrl) URL.revokeObjectURL(stagedPreviewUrl);
    };
  }, [stagedPreviewUrl]);

  const activePreviewUrl = stagedPreviewUrl || mediaUrlInput.trim();
  useEffect(() => {
    setPreviewFailed(false);
  }, [activePreviewUrl]);

  if (!mode) return null;

  const isGifFile = stagedFile?.type === 'image/gif';

  function handleSelectFile(file: File | null) {
    if (!file) return;
    setErrorText(null);
    const check = validatePhotoUploadFile(file, true);
    if ('error' in check) {
      setErrorText(check.error);
      return;
    }
    if (stagedPreviewUrl) URL.revokeObjectURL(stagedPreviewUrl);
    setStagedFile(file);
    setStagedPreviewUrl(URL.createObjectURL(file));
    setAvatarZoom(1);
    setAvatarOffsetX(0);
    setAvatarOffsetY(0);
    setCoverPosX(50);
    setCoverPosY(50);
  }

  async function handleSave(removeExisting = false) {
    if (!mode || isSaving) return;
    setIsSaving(true);
    setErrorText(null);

    try {
      let nextUrl = removeExisting ? '' : mediaUrlInput.trim();

      if (!removeExisting && stagedFile && stagedPreviewUrl) {
        let uploadFile = stagedFile;
        if (mode === 'avatar' && !isGifFile) {
          const cropped = await renderCroppedAvatarFile({
            sourceUrl: stagedPreviewUrl,
            zoom: avatarZoom,
            offsetXPercent: avatarOffsetX,
            offsetYPercent: avatarOffsetY,
            outputSize: 512,
          });
          if (cropped) uploadFile = cropped;
        }
        const photoRecord = await uploadAndCreateUserPhoto({
          userId: user.id,
          file: uploadFile,
          caption: mode === 'avatar' ? 'Updated profile picture' : 'Updated cover photo',
          privacy: 'public',
          source: mode,
        });
        nextUrl = photoRecord.image_url;
        onPhotoAdded?.(photoRecord);
      } else if (!removeExisting && nextUrl) {
        if (!/^https?:\/\//i.test(nextUrl)) {
          throw new Error('Please enter a valid https:// image URL or upload/choose a photo.');
        }
        nextUrl = await ensurePermanentPublicProfileMediaUrl({
          userId: user.id,
          url: nextUrl,
          kind: mode,
          storagePath: selectedPhotoStoragePath || undefined,
        });
      }

      const nextCoverPosition =
        mode === 'cover'
          ? removeExisting
            ? '50% 50%'
            : formatCoverPosition(coverPosX, coverPosY)
          : currentProfile.cover_position || '50% 50%';

      await upsertProfileMediaRecord({
        userId: user.id,
        profilePictureUrl: mode === 'avatar' ? nextUrl : currentProfile.avatar_url,
        coverPhotoUrl: mode === 'cover' ? nextUrl : currentProfile.cover_url,
        coverPosition: nextCoverPosition,
      });

      const res = await updateOwnProfileMedia({
        userId: user.id,
        currentProfile: {
          display_name: currentProfile.display_name,
          username: currentProfile.username,
          bio: currentProfile.bio,
          location: currentProfile.location,
          avatar_url: currentProfile.avatar_url,
          cover_url: currentProfile.cover_url,
          banner_tone: currentProfile.banner_tone,
          name_changed_at: currentProfile.name_changed_at,
          is_owner: isOwner,
          is_verified: isVerified,
        },
        avatarUrl: mode === 'avatar' ? nextUrl : undefined,
        coverUrl: mode === 'cover' ? nextUrl : undefined,
        bannerTone: mode === 'cover' ? bannerTone : undefined,
      });

      showToast({
        type: 'success',
        title: removeExisting
          ? mode === 'cover'
            ? 'Cover photo removed'
            : 'Profile photo removed'
          : mode === 'cover'
            ? 'Cover photo updated'
            : 'Profile photo updated',
      });

      onSaved({
        profile: res.profile,
        updatedUser: res.updatedUser,
        coverPosition: nextCoverPosition,
      });
      onClose();
    } catch (err) {
      if (err instanceof Error && err.name === 'SocialSetupError' && onServiceError) {
        onServiceError(err);
        onClose();
      } else {
        setErrorText(err instanceof Error ? err.message : 'Could not update photo.');
      }
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div
      onClick={() => {
        if (!isSaving) onClose();
      }}
      className="fixed inset-0 z-[65] bg-black/60 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'avatar' ? 'Edit profile picture' : 'Edit cover photo'}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl glass-modal rounded-3xl overflow-hidden my-auto shadow-2xl border border-white/25 dark:border-white/15"
      >
        <div className="px-5 py-4 border-b border-black/[0.06] dark:border-white/[0.08] glass-bar flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {mode === 'avatar' ? (
              <Camera className="w-5 h-5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
            ) : (
              <ImageIcon className="w-5 h-5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
            )}
            <h2 className="font-serif text-lg font-bold text-[#1C1014] dark:text-zinc-100">
              {mode === 'avatar' ? 'Update Profile Picture' : 'Update Cover Photo'}
            </h2>
          </div>

          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-xl text-[#5C434B] dark:text-zinc-300 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          {/* Interactive Live Preview */}
          {mode === 'cover' ? (
            <div className="space-y-2">
              <div
                onPointerDown={(e) => {
                  if (!activePreviewUrl) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  dragCoverRef.current = {
                    pointerId: e.pointerId,
                    startX: e.clientX,
                    startY: e.clientY,
                    originX: coverPosX,
                    originY: coverPosY,
                    width: rect.width,
                    height: rect.height,
                  };
                }}
                onPointerMove={(e) => {
                  const drag = dragCoverRef.current;
                  if (!drag || drag.pointerId !== e.pointerId) return;
                  const dx = ((e.clientX - drag.startX) / Math.max(120, drag.width)) * -100;
                  const dy = ((e.clientY - drag.startY) / Math.max(80, drag.height)) * -100;
                  setCoverPosX(Math.max(0, Math.min(100, drag.originX + dx)));
                  setCoverPosY(Math.max(0, Math.min(100, drag.originY + dy)));
                }}
                onPointerUp={(e) => {
                  if (dragCoverRef.current?.pointerId === e.pointerId) {
                    dragCoverRef.current = null;
                  }
                }}
                className={`relative aspect-[16/9] max-h-[220px] w-full rounded-2xl overflow-hidden border border-black/10 dark:border-white/10 bg-gradient-to-r ${BANNER_GRADIENTS[bannerTone]} select-none ${
                  activePreviewUrl ? 'cursor-grab active:cursor-grabbing' : ''
                }`}
              >
                {activePreviewUrl && !previewFailed && (
                  <img
                    src={activePreviewUrl}
                    alt="Cover preview"
                    draggable={false}
                    onError={() => setPreviewFailed(true)}
                    style={{ objectPosition: `${Math.round(coverPosX)}% ${Math.round(coverPosY)}%` }}
                    className="w-full h-full object-cover"
                  />
                )}
                {activePreviewUrl && (
                  <div className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/60 text-white text-[11px] font-medium backdrop-blur-md pointer-events-none">
                    <Move className="w-3 h-3" aria-hidden="true" />
                    <span>Drag cover to reposition</span>
                  </div>
                )}
              </div>

              {activePreviewUrl && (
                <div className="flex items-center justify-between text-xs text-[#6B5058] dark:text-zinc-400">
                  <span className="font-mono tabular-nums">
                    Position: {Math.round(coverPosX)}% {Math.round(coverPosY)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setCoverPosX(50);
                      setCoverPosY(50);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#881337] dark:text-rose-300 hover:underline cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    <span>Center</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex justify-center">
                <div
                  onPointerDown={(e) => {
                    if (!activePreviewUrl || isGifFile) return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    dragAvatarRef.current = {
                      pointerId: e.pointerId,
                      startX: e.clientX,
                      startY: e.clientY,
                      originX: avatarOffsetX,
                      originY: avatarOffsetY,
                    };
                  }}
                  onPointerMove={(e) => {
                    const drag = dragAvatarRef.current;
                    if (!drag || drag.pointerId !== e.pointerId) return;
                    const dx = ((e.clientX - drag.startX) / 56) * 25;
                    const dy = ((e.clientY - drag.startY) / 56) * 25;
                    setAvatarOffsetX(Math.max(-50, Math.min(50, drag.originX + dx)));
                    setAvatarOffsetY(Math.max(-50, Math.min(50, drag.originY + dy)));
                  }}
                  onPointerUp={(e) => {
                    if (dragAvatarRef.current?.pointerId === e.pointerId) {
                      dragAvatarRef.current = null;
                    }
                  }}
                  className={`w-32 h-32 rounded-full overflow-hidden border-4 border-white dark:border-zinc-800 bg-gradient-to-br from-[#580B1F] to-[#9F1239] shadow-lg flex items-center justify-center select-none ${
                    activePreviewUrl && !isGifFile ? 'cursor-grab active:cursor-grabbing' : ''
                  }`}
                >
                  {activePreviewUrl && !previewFailed ? (
                    <img
                      src={activePreviewUrl}
                      alt="Avatar preview"
                      draggable={false}
                      onError={() => setPreviewFailed(true)}
                      style={
                        isGifFile
                          ? undefined
                          : {
                              transform: `scale(${avatarZoom}) translate(${avatarOffsetX * 0.35}%, ${avatarOffsetY * 0.35}%)`,
                            }
                      }
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-3xl font-serif font-bold text-white">
                      {getInitials(currentProfile.display_name)}
                    </span>
                  )}
                </div>
              </div>

              {stagedFile && !isGifFile && (
                <div className="flex items-center gap-3 px-3 py-2 rounded-xl glass-subtle">
                  <ZoomIn className="w-4 h-4 text-[#881337] dark:text-rose-400 shrink-0" aria-hidden="true" />
                  <input
                    type="range"
                    min={1}
                    max={2.5}
                    step={0.05}
                    value={avatarZoom}
                    onChange={(e) => setAvatarZoom(Number(e.target.value))}
                    aria-label="Avatar crop zoom"
                    className="flex-1 accent-[#881337]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setAvatarZoom(1);
                      setAvatarOffsetX(0);
                      setAvatarOffsetY(0);
                    }}
                    className="text-xs font-semibold text-[#5C434B] dark:text-zinc-300 cursor-pointer"
                  >
                    Reset
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Source Switcher */}
          <div className="grid grid-cols-3 gap-1 p-1 glass-subtle rounded-xl">
            {(
              [
                { id: 'upload', label: 'Upload Photo' },
                { id: 'photos', label: `Your Photos (${existingPhotos.length})` },
                { id: 'url', label: 'Paste URL' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSourceTab(tab.id)}
                className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  sourceTab === tab.id
                    ? 'bg-white/95 dark:bg-zinc-900/95 text-[#881337] dark:text-rose-300 shadow-xs'
                    : 'text-[#5C434B] dark:text-zinc-400'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {sourceTab === 'upload' ? (
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp,.gif,image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  handleSelectFile(e.target.files?.[0] ?? null);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={isSaving}
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-3 px-4 rounded-2xl border-2 border-dashed border-[#DEC7CE] dark:border-white/15 hover:border-[#881337] dark:hover:border-rose-400 glass-subtle text-sm font-semibold text-[#4C0519] dark:text-rose-200 flex items-center justify-center gap-2 cursor-pointer"
              >
                <Upload className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                <span>{stagedFile ? stagedFile.name : 'Choose JPG, PNG, WEBP, or GIF'}</span>
              </button>
            </div>
          ) : sourceTab === 'photos' ? (
            existingPhotos.length === 0 ? (
              <p className="text-xs text-center text-[#6B5058] dark:text-zinc-400 py-5">
                No uploaded photos yet. Upload a photo above or in your Photos tab.
              </p>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-52 overflow-y-auto pr-1">
                {existingPhotos.map((p) => {
                  const selected = !stagedFile && mediaUrlInput.trim() === p.image_url;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        if (stagedPreviewUrl) URL.revokeObjectURL(stagedPreviewUrl);
                        setStagedFile(null);
                        setStagedPreviewUrl(null);
                        setSelectedPhotoStoragePath(p.storage_path || '');
                        setMediaUrlInput(p.image_url);
                        setCoverPosX(50);
                        setCoverPosY(50);
                      }}
                      className={`relative aspect-square rounded-xl overflow-hidden border-2 cursor-pointer transition-all ${
                        selected
                          ? 'border-[#881337] dark:border-rose-400 ring-2 ring-[#881337]/30'
                          : 'border-transparent hover:border-[#881337]/50'
                      }`}
                    >
                      <img
                        src={p.thumbnail_url || p.image_url}
                        alt={p.caption || 'Uploaded photo'}
                        className="w-full h-full object-cover"
                      />
                      {selected && (
                        <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#881337] text-white flex items-center justify-center">
                          <Check className="w-3 h-3" aria-hidden="true" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )
          ) : (
            <div className="relative">
              <Link2
                className="w-4 h-4 text-[#8E737B] dark:text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="url"
                value={mediaUrlInput}
                onChange={(e) => {
                  if (stagedPreviewUrl) {
                    URL.revokeObjectURL(stagedPreviewUrl);
                    setStagedPreviewUrl(null);
                  }
                  setStagedFile(null);
                  setSelectedPhotoStoragePath('');
                  setMediaUrlInput(e.target.value);
                }}
                placeholder="https://example.com/photo.jpg"
                disabled={isSaving}
                className="w-full pl-9 pr-3 py-2.5 text-sm glass-input text-[#1C1014] dark:text-zinc-100 rounded-xl focus:outline-none focus:border-[#881337]"
              />
            </div>
          )}

          {mode === 'cover' && (
            <div>
              <label className="block text-xs font-semibold text-[#5C434B] dark:text-zinc-300 mb-1.5">
                Fallback Cover Gradient
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {(['maroon', 'rosewood', 'obsidian', 'crimson'] as const).map((tone) => (
                  <button
                    key={tone}
                    type="button"
                    onClick={() => setBannerTone(tone)}
                    className={`py-2 px-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                      bannerTone === tone
                        ? 'border-[#881337] dark:border-rose-400 bg-[#881337]/12 dark:bg-rose-500/20 text-[#4C0519] dark:text-rose-200'
                        : 'glass-subtle text-[#5C434B] dark:text-zinc-300'
                    }`}
                  >
                    {BANNER_LABELS[tone].split(' ')[0]}
                  </button>
                ))}
              </div>
            </div>
          )}

          {errorText && (
            <p
              role="alert"
              className="text-xs text-red-700 dark:text-red-300 bg-red-500/10 border border-red-400/25 rounded-xl px-3 py-2"
            >
              {errorText}
            </p>
          )}

          {(isOwner || Boolean(errorText)) && (
            <div className="rounded-xl glass-subtle px-3 py-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5C434B] dark:text-zinc-300">
                  <Database className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                  <span>Supabase Photos &amp; Cover SQL</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowSql((prev) => !prev)}
                  className="text-xs font-semibold text-[#881337] dark:text-rose-300 hover:underline cursor-pointer"
                >
                  {showSql ? 'Hide SQL' : 'View SQL'}
                </button>
              </div>
              {showSql && (
                <div className="space-y-2">
                  <pre className="max-h-36 overflow-auto rounded-lg bg-[#240912] p-2.5 text-[10px] leading-relaxed font-mono text-rose-50">
                    {`${PROFILE_MEDIA_SETUP_SQL}\n\n${PHOTOS_ALBUMS_SETUP_SQL}`}
                  </pre>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard
                        .writeText(`${PROFILE_MEDIA_SETUP_SQL}\n\n${PHOTOS_ALBUMS_SETUP_SQL}`)
                        .then(() => {
                          setCopiedSql(true);
                          window.setTimeout(() => setCopiedSql(false), 1800);
                        })
                        .catch(() => {});
                    }}
                    className="min-h-[34px] px-3 rounded-lg bg-[#881337] hover:bg-[#4C0519] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedSql ? 'Copied SQL' : 'Copy Full Media SQL'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
            {(mode === 'cover' ? currentProfile.cover_url : currentProfile.avatar_url) ? (
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleSave(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-semibold text-red-700 dark:text-red-300 bg-red-500/12 hover:bg-red-500/20 border border-red-400/25 rounded-xl cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Remove {mode === 'cover' ? 'Cover' : 'Photo'}</span>
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                disabled={isSaving}
                onClick={onClose}
                className="px-4 py-2 min-h-[40px] text-xs font-semibold text-[#5C434B] dark:text-zinc-300 glass-subtle rounded-xl cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => void handleSave(false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] text-xs font-semibold text-white bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 rounded-xl cursor-pointer disabled:opacity-60"
              >
                {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                <span>Save Changes</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
