import { Check, EyeOff, Loader2, Shuffle, Sparkles, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import {
  ANON_NICKNAME_MAX,
  AnonymousPixelAvatar,
  generateRandomAnonNickname,
  saveAnonNickname,
  validateAnonNickname,
} from '../lib/pixelAvatar';

interface AnonymousNicknameModalProps {
  isOpen: boolean;
  userId: string;
  initialNickname?: string;
  isFirstTime?: boolean;
  blockedWords?: string[];
  onClose: () => void;
  onSaved: (nickname: string) => void;
}

export function AnonymousNicknameModal({
  isOpen,
  userId,
  initialNickname = '',
  isFirstTime = true,
  blockedWords = [],
  onClose,
  onSaved,
}: AnonymousNicknameModalProps) {
  const [draft, setDraft] = useState(initialNickname);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setDraft(initialNickname);
    setError(null);
  }, [isOpen, initialNickname]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isSaving, onClose]);

  const previewName = draft.trim() || 'YourNickname';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const check = validateAnonNickname(draft, blockedWords);
    if (!check.ok) {
      setError(check.error);
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      const saved = await saveAnonNickname(userId, check.value, blockedWords);
      onSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save nickname.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => !isSaving && onClose()}
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Choose Anonymous Nickname"
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0, y: 8 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0, y: 8 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-[#161221]/95 backdrop-blur-2xl border border-[#F6DF8D]/25 text-white shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[#2C233F] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-full bg-[#2D141B] text-[#F6DF8D] border border-[#F6DF8D]/30 flex items-center justify-center shrink-0">
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-[#F6DF8D] truncate">
                    {isFirstTime ? 'Choose Your Anonymous Nickname' : 'Edit Anonymous Nickname'}
                  </h2>
                  <p className="text-xs text-zinc-300 truncate">
                    Your unique pixel persona for Anonymous Mode
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={isSaving}
                onClick={onClose}
                aria-label="Cancel"
                className="w-9 h-9 rounded-full hover:bg-white/10 text-zinc-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              {/* Live Pixel Persona Card */}
              <div className="rounded-2xl bg-[#0E0B16]/90 border border-[#2C233F] p-3.5 flex items-center gap-3.5">
                <div className="relative shrink-0">
                  <AnonymousPixelAvatar
                    seedId={userId}
                    alt="Your unique anonymous pixel avatar"
                    className="w-14 h-14 rounded-2xl border-2 border-[#F6DF8D]/40 bg-[#1A102B]"
                  />
                  <span
                    className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-[#2D141B] border border-[#F6DF8D]/40 text-[#F6DF8D] flex items-center justify-center"
                    aria-hidden="true"
                  >
                    <Sparkles className="w-2.5 h-2.5" />
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-white truncate">{previewName}</p>
                  <p className="text-[11px] text-[#F6DF8D]/90 font-medium">
                    Generated pixel avatar · Unique to your account
                  </p>
                  <p className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
                    Real name, photo, and profile link stay completely hidden.
                  </p>
                </div>
              </div>

              {/* Nickname Input */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="anon-nickname-input"
                    className="text-xs font-semibold text-zinc-200"
                  >
                    Anonymous Nickname
                  </label>
                  <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
                    {draft.trim().length}/{ANON_NICKNAME_MAX}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    id="anon-nickname-input"
                    type="text"
                    autoFocus
                    maxLength={ANON_NICKNAME_MAX}
                    value={draft}
                    disabled={isSaving}
                    onChange={(e) => {
                      setDraft(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="e.g. MidnightFox, NeonOwl..."
                    className="flex-1 min-w-0 px-3.5 py-2.5 min-h-[44px] rounded-xl bg-[#0E0B16] border border-[#2C233F] focus:border-[#F6DF8D]/70 focus:outline-none text-sm text-white placeholder:text-zinc-500"
                  />
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => {
                      setDraft(generateRandomAnonNickname(userId));
                      setError(null);
                    }}
                    title="Generate random nickname"
                    aria-label="Generate random nickname"
                    className="h-[44px] px-3 rounded-xl bg-[#2D141B] hover:bg-[#3E1B24] border border-[#F6DF8D]/25 text-[#F6DF8D] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Shuffle className="w-4 h-4" aria-hidden="true" />
                    <span className="hidden sm:inline">Random</span>
                  </button>
                </div>

                {error && (
                  <p role="alert" className="text-xs text-rose-300 pt-0.5">
                    {error}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={onClose}
                  className="px-4 py-2.5 min-h-[42px] rounded-xl bg-white/5 hover:bg-white/10 text-xs font-semibold text-zinc-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving || draft.trim().length < 2}
                  className="px-4 py-2.5 min-h-[42px] rounded-xl bg-[#F6DF8D] hover:bg-[#F8E7A6] text-[#140F1C] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" aria-hidden="true" />
                      <span>{isFirstTime ? 'Enter Anonymous Mode' : 'Save Nickname'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
