import type { User } from '@supabase/supabase-js';
import {
  Camera,
  Check,
  Image as ImageIcon,
  Loader2,
  Move,
  RotateCcw,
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
import { uploadAndCreateUserPhoto, upsertProfileMediaRecord } from '../services/photosService';
import { updateOwnProfile } from '../services/socialService';
import { supabase } from '../supabaseClient';
import {
  type BannerTone,
  PROFILE_BIO_MAX,
  PROFILE_DISPLAY_NAME_MAX,
  PROFILE_USERNAME_MAX,
  type UserProfileRecord,
} from '../types/social';
import { useToast } from './ToastProvider';

interface FirstTimeProfileSetupModalProps {
  isOpen: boolean;
  user: User;
  initialDisplayName: string;
  initialUsername?: string;
  initialBio?: string;
  isOwner: boolean;
  isVerified: boolean;
  onCompleted: (profile: UserProfileRecord, updatedUser: User | null) => void;
  onSkipped: (updatedUser: User | null) => void;
}

const COVER_TONES: Record<BannerTone, { label: string; gradient: string }> = {
  maroon: { label: 'Royal Maroon', gradient: 'from-[#4C0519] via-[#7F1D1D] to-[#9F1239]' },
  rosewood: { label: 'Rosewood', gradient: 'from-[#3B0A18] via-[#6D102A] to-[#BE123C]' },
  obsidian: { label: 'Obsidian', gradient: 'from-[#1C1014] via-[#4C0519] to-[#2D141B]' },
  crimson: { label: 'Crimson', gradient: 'from-[#580B1F] via-[#9F1239] to-[#E11D48]' },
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

export function FirstTimeProfileSetupModal({
  isOpen,
  user,
  initialDisplayName,
  initialUsername = '',
  initialBio = '',
  isOwner,
  isVerified,
  onCompleted,
  onSkipped,
}: FirstTimeProfileSetupModalProps) {
  const { showToast } = useToast();

  const [displayName, setDisplayName] = useState(initialDisplayName);
  const [username, setUsername] = useState(
    initialUsername ||
      initialDisplayName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '')
        .slice(0, 18),
  );
  const [bio, setBio] = useState(initialBio);
  const [bannerTone, setBannerTone] = useState<BannerTone>('maroon');

  // Avatar file & interactive crop state
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null);
  const [avatarPreviewFailed, setAvatarPreviewFailed] = useState(false);
  const [avatarZoom, setAvatarZoom] = useState(1);
  const [avatarOffsetX, setAvatarOffsetX] = useState(0);
  const [avatarOffsetY, setAvatarOffsetY] = useState(0);

  // Cover file & drag-to-position state
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = useState<string | null>(null);
  const [coverPreviewFailed, setCoverPreviewFailed] = useState(false);
  const [coverPosX, setCoverPosX] = useState(50);
  const [coverPosY, setCoverPosY] = useState(50);

  useEffect(() => {
    setAvatarPreviewFailed(false);
  }, [avatarPreviewUrl]);

  useEffect(() => {
    setCoverPreviewFailed(false);
  }, [coverPreviewUrl]);

  const [isSaving, setIsSaving] = useState(false);
  const [isSkipping, setIsSkipping] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const avatarInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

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
    return () => {
      if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
    };
  }, [avatarPreviewUrl]);

  useEffect(() => {
    return () => {
      if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    };
  }, [coverPreviewUrl]);

  if (!isOpen) return null;

  function handlePickAvatar(file: File | null) {
    if (!file) return;
    setErrorText(null);
    const check = validatePhotoUploadFile(file, true);
    if ('error' in check) {
      setErrorText(check.error);
      return;
    }
    if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
    setAvatarFile(file);
    setAvatarPreviewUrl(URL.createObjectURL(file));
    setAvatarZoom(1);
    setAvatarOffsetX(0);
    setAvatarOffsetY(0);
  }

  function handlePickCover(file: File | null) {
    if (!file) return;
    setErrorText(null);
    const check = validatePhotoUploadFile(file, true);
    if ('error' in check) {
      setErrorText(check.error);
      return;
    }
    if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    setCoverFile(file);
    setCoverPreviewUrl(URL.createObjectURL(file));
    setCoverPosX(50);
    setCoverPosY(50);
  }

  async function markOnboardingCompleteFlag(): Promise<User | null> {
    try {
      window.localStorage.setItem(`onewall_onboarding_done_${user.id}`, '1');
    } catch {
      // Ignore storage failures
    }
    try {
      const { data } = await supabase.auth.updateUser({
        data: { onewall_onboarding_completed: true },
      });
      return data?.user ?? null;
    } catch {
      return null;
    }
  }

  async function handleSkip() {
    if (isSaving || isSkipping) return;
    setIsSkipping(true);
    try {
      const updatedUser = await markOnboardingCompleteFlag();
      onSkipped(updatedUser);
    } finally {
      setIsSkipping(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isSaving || isSkipping) return;

    const cleanName = displayName.trim().slice(0, PROFILE_DISPLAY_NAME_MAX);
    if (!cleanName) {
      setErrorText('Please enter your display name.');
      return;
    }

    setIsSaving(true);
    setErrorText(null);

    try {
      let nextAvatarUrl = '';
      let nextCoverUrl = '';
      const coverPosition = formatCoverPosition(coverPosX, coverPosY);

      if (avatarFile && avatarPreviewUrl) {
        let finalAvatarFile = avatarFile;
        if (avatarFile.type !== 'image/gif') {
          const cropped = await renderCroppedAvatarFile({
            sourceUrl: avatarPreviewUrl,
            zoom: avatarZoom,
            offsetXPercent: avatarOffsetX,
            offsetYPercent: avatarOffsetY,
            outputSize: 512,
          });
          if (cropped) {
            finalAvatarFile = cropped;
          }
        }
        const photoRecord = await uploadAndCreateUserPhoto({
          userId: user.id,
          file: finalAvatarFile,
          caption: 'Profile picture',
          privacy: 'public',
          source: 'avatar',
        });
        nextAvatarUrl = photoRecord.image_url;
      }

      if (coverFile) {
        const coverRecord = await uploadAndCreateUserPhoto({
          userId: user.id,
          file: coverFile,
          caption: 'Cover photo',
          privacy: 'public',
          source: 'cover',
        });
        nextCoverUrl = coverRecord.image_url;
      }

      await upsertProfileMediaRecord({
        userId: user.id,
        profilePictureUrl: nextAvatarUrl,
        coverPhotoUrl: nextCoverUrl,
        coverPosition,
      });

      const res = await updateOwnProfile({
        userId: user.id,
        displayName: cleanName,
        previousDisplayName: initialDisplayName,
        previousNameChangedAt: null,
        username,
        bio,
        location: '',
        avatarUrl: nextAvatarUrl,
        coverUrl: nextCoverUrl,
        bannerTone,
        isOwner,
        isVerified,
      });

      const updatedFlagUser = await markOnboardingCompleteFlag();
      showToast({
        type: 'success',
        title: 'Welcome to ONEWALL!',
        message: 'Your profile is all set up.',
      });
      onCompleted(res.profile, updatedFlagUser ?? res.updatedUser);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Could not save your profile setup.');
    } finally {
      setIsSaving(false);
    }
  }

  const parsedPos = parseCoverPosition(formatCoverPosition(coverPosX, coverPosY));

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Set up your ONEWALL profile"
    >
      <div className="w-full max-w-2xl glass-modal rounded-3xl overflow-hidden my-auto shadow-2xl border border-white/25 dark:border-white/15">
        {/* Top Modal Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-black/[0.06] dark:border-white/[0.08] glass-bar flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl overflow-hidden shadow-xs flex items-center justify-center shrink-0 border border-black/5 dark:border-white/10 bg-white/90 dark:bg-white/10">
              <img
                src="/onewallnewlogo.png?v=6"
                alt="ONEWALL"
                className="w-full h-full object-contain rounded-xl"
              />
            </div>
            <div className="min-w-0">
              <h2 className="font-serif text-lg sm:text-xl font-bold text-[#1C1014] dark:text-zinc-100 truncate">
                Set Up Your Profile
              </h2>
              <p className="text-xs text-[#5C434B] dark:text-zinc-400 truncate">
                Add your name, profile photo, and cover banner so friends recognize you on ONEWALL.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isSaving || isSkipping}
            onClick={() => void handleSkip()}
            aria-label="Skip profile setup"
            className="p-2 rounded-xl text-[#5C434B] dark:text-zinc-300 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* Interactive Facebook-Style Cover + Overlapping Profile Picture Preview */}
          <div className="rounded-2xl overflow-hidden border border-black/10 dark:border-white/10 glass-subtle">
            <div
              onPointerDown={(e) => {
                if (!coverPreviewUrl) return;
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
              className={`relative aspect-[16/9] max-h-[210px] w-full bg-gradient-to-r ${COVER_TONES[bannerTone].gradient} overflow-hidden select-none ${
                coverPreviewUrl ? 'cursor-grab active:cursor-grabbing' : ''
              }`}
            >
              {coverPreviewUrl && !coverPreviewFailed && (
                <img
                  src={coverPreviewUrl}
                  alt="Cover preview"
                  draggable={false}
                  onLoad={(e) => {
                    if (e.currentTarget.naturalWidth === 0) setCoverPreviewFailed(true);
                  }}
                  onError={() => setCoverPreviewFailed(true)}
                  style={{ objectPosition: `${parsedPos.x}% ${parsedPos.y}%` }}
                  className="w-full h-full object-cover"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/20 pointer-events-none" />

              {coverPreviewUrl && (
                <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/55 text-white text-[11px] font-medium backdrop-blur-md pointer-events-none">
                  <Move className="w-3 h-3" aria-hidden="true" />
                  <span>Drag to reposition</span>
                </div>
              )}

              <div className="absolute top-3 right-3 flex items-center gap-1.5">
                {coverPreviewUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
                      setCoverFile(null);
                      setCoverPreviewUrl(null);
                      setCoverPosX(50);
                      setCoverPosY(50);
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-black/55 hover:bg-black/75 text-white text-xs font-semibold backdrop-blur-md cursor-pointer"
                  >
                    Remove
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => coverInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl glass-icon-overlay text-xs font-semibold text-white cursor-pointer"
                >
                  <ImageIcon className="w-3.5 h-3.5 text-rose-300" aria-hidden="true" />
                  <span>{coverPreviewUrl ? 'Change Cover' : 'Add Cover Photo'}</span>
                </button>
              </div>
              <input
                ref={coverInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp,.gif,image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  handlePickCover(e.target.files?.[0] ?? null);
                  e.target.value = '';
                }}
              />
            </div>

            {/* Overlapping Circular Profile Picture + Interactive Cropper */}
            <div className="px-4 sm:px-5 pb-4 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="flex items-end gap-3.5">
                <div className="relative -mt-12 w-24 h-24 shrink-0">
                  <div
                    onPointerDown={(e) => {
                      if (!avatarPreviewUrl || avatarFile?.type === 'image/gif') return;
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
                      const dx = ((e.clientX - drag.startX) / 48) * 25;
                      const dy = ((e.clientY - drag.startY) / 48) * 25;
                      setAvatarOffsetX(Math.max(-50, Math.min(50, drag.originX + dx)));
                      setAvatarOffsetY(Math.max(-50, Math.min(50, drag.originY + dy)));
                    }}
                    onPointerUp={(e) => {
                      if (dragAvatarRef.current?.pointerId === e.pointerId) {
                        dragAvatarRef.current = null;
                      }
                    }}
                    className={`w-full h-full rounded-full overflow-hidden border-4 border-white dark:border-zinc-900 bg-gradient-to-br from-[#580B1F] to-[#9F1239] shadow-md flex items-center justify-center select-none ${
                      avatarPreviewUrl && avatarFile?.type !== 'image/gif'
                        ? 'cursor-grab active:cursor-grabbing'
                        : ''
                    }`}
                  >
                    {avatarPreviewUrl && !avatarPreviewFailed ? (
                      <img
                        src={avatarPreviewUrl}
                        alt="Profile photo preview"
                        draggable={false}
                        onLoad={(e) => {
                          if (e.currentTarget.naturalWidth === 0) setAvatarPreviewFailed(true);
                        }}
                        onError={() => setAvatarPreviewFailed(true)}
                        style={
                          avatarFile?.type === 'image/gif'
                            ? undefined
                            : {
                                transform: `scale(${avatarZoom}) translate(${avatarOffsetX * 0.35}%, ${avatarOffsetY * 0.35}%)`,
                              }
                        }
                        className="w-full h-full object-cover transition-transform duration-75"
                      />
                    ) : (
                      <span className="text-2xl font-serif font-bold text-white">
                        {getInitials(displayName || 'User')}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => avatarInputRef.current?.click()}
                    aria-label="Upload profile picture"
                    className="absolute bottom-0 right-0 w-8 h-8 rounded-full glass-icon-overlay border-2! border-white! dark:border-zinc-900! flex items-center justify-center text-white cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,.gif,image/jpeg,image/png,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => {
                      handlePickAvatar(e.target.files?.[0] ?? null);
                      e.target.value = '';
                    }}
                  />
                </div>

                <div className="min-w-0 pt-1">
                  <p className="text-base font-bold text-[#1C1014] dark:text-zinc-100 truncate">
                    {displayName.trim() || 'Your Name'}
                  </p>
                  <p className="text-xs font-mono text-[#6B5058] dark:text-zinc-400 truncate">
                    {username.trim() ? `@${username.trim().replace(/^@+/, '')}` : '@onewall_member'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 text-xs font-semibold text-[#4C0519] dark:text-rose-200 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                  <span>{avatarPreviewUrl ? 'Change Photo' : 'Upload Profile Photo'}</span>
                </button>
                {avatarPreviewUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      URL.revokeObjectURL(avatarPreviewUrl);
                      setAvatarFile(null);
                      setAvatarPreviewUrl(null);
                      setAvatarZoom(1);
                      setAvatarOffsetX(0);
                      setAvatarOffsetY(0);
                    }}
                    className="px-2.5 py-1.5 rounded-xl text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            {avatarPreviewUrl && avatarFile?.type !== 'image/gif' && (
              <div className="px-4 sm:px-5 pb-3.5 pt-2 border-t border-black/[0.06] dark:border-white/[0.08] flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#5C434B] dark:text-zinc-300">
                  <ZoomIn className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                  <span>Crop Zoom</span>
                </span>
                <input
                  type="range"
                  min={1}
                  max={2.5}
                  step={0.05}
                  value={avatarZoom}
                  onChange={(e) => setAvatarZoom(Number(e.target.value))}
                  aria-label="Profile picture crop zoom"
                  className="flex-1 min-w-[120px] accent-[#881337]"
                />
                <button
                  type="button"
                  onClick={() => {
                    setAvatarZoom(1);
                    setAvatarOffsetX(0);
                    setAvatarOffsetY(0);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg glass-subtle text-[11px] font-semibold text-[#5C434B] dark:text-zinc-300 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              </div>
            )}
          </div>

          {/* Name, Username, Bio & Cover Theme */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="setup-display-name"
                className="block text-xs font-semibold text-[#5C434B] dark:text-zinc-300 mb-1"
              >
                Display Name *
              </label>
              <input
                id="setup-display-name"
                type="text"
                required
                maxLength={PROFILE_DISPLAY_NAME_MAX}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your full name"
                className="w-full px-3.5 py-2.5 text-sm glass-input text-[#1C1014] dark:text-zinc-100 rounded-xl focus:border-[#881337] dark:focus:border-rose-400 focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="setup-username"
                className="block text-xs font-semibold text-[#5C434B] dark:text-zinc-300 mb-1"
              >
                Username (optional)
              </label>
              <input
                id="setup-username"
                type="text"
                maxLength={PROFILE_USERNAME_MAX}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. alex_onewall"
                className="w-full px-3.5 py-2.5 text-sm font-mono glass-input text-[#1C1014] dark:text-zinc-100 rounded-xl focus:border-[#881337] dark:focus:border-rose-400 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="setup-bio"
              className="block text-xs font-semibold text-[#5C434B] dark:text-zinc-300 mb-1"
            >
              Short Bio (optional · {bio.length}/{PROFILE_BIO_MAX})
            </label>
            <textarea
              id="setup-bio"
              rows={2}
              maxLength={PROFILE_BIO_MAX}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Say hello to the ONEWALL community..."
              className="w-full px-3.5 py-2 text-sm glass-input text-[#1C1014] dark:text-zinc-100 rounded-xl focus:border-[#881337] dark:focus:border-rose-400 focus:outline-none resize-none"
            />
          </div>

          {!coverPreviewUrl && (
            <div>
              <p className="text-xs font-semibold text-[#5C434B] dark:text-zinc-300 mb-1.5">
                Cover Gradient Theme
              </p>
              <div className="grid grid-cols-4 gap-2">
                {(['maroon', 'rosewood', 'obsidian', 'crimson'] as const).map((tone) => (
                  <button
                    key={tone}
                    type="button"
                    onClick={() => setBannerTone(tone)}
                    className={`py-2 px-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                      bannerTone === tone
                        ? 'border-[#881337] dark:border-rose-400 bg-[#881337]/12 dark:bg-rose-500/20 text-[#4C0519] dark:text-rose-200'
                        : 'glass-subtle text-[#5C434B] dark:text-zinc-300'
                    }`}
                  >
                    {COVER_TONES[tone].label.split(' ')[0]}
                  </button>
                ))}
              </div>
            </div>
          )}

          {errorText && (
            <p
              role="alert"
              className="text-xs text-red-700 dark:text-red-300 bg-red-500/10 border border-red-400/25 rounded-xl px-3.5 py-2.5"
            >
              {errorText}
            </p>
          )}

          <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              disabled={isSaving || isSkipping}
              onClick={() => void handleSkip()}
              className="px-4 py-2.5 min-h-[42px] rounded-xl glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 text-xs sm:text-sm font-semibold text-[#5C434B] dark:text-zinc-300 cursor-pointer disabled:opacity-50"
            >
              {isSkipping ? 'Skipping...' : 'Skip for now'}
            </button>

            <button
              type="submit"
              disabled={isSaving || isSkipping || !displayName.trim()}
              className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[42px] rounded-xl bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 text-white text-xs sm:text-sm font-semibold cursor-pointer disabled:opacity-60 shadow-md"
            >
              {isSaving ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Check className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{isSaving ? 'Saving Profile...' : 'Save & Continue'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
