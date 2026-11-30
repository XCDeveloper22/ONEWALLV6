import type { User } from '@supabase/supabase-js';
import { BadgeCheck, CheckCircle2, ExternalLink, Loader2, ThumbsUp, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { FACEBOOK_PAGE_URL } from '../lib/identity';
import { claimFacebookVerification } from '../services/verificationService';

interface VerifyAccountModalProps {
  isOpen: boolean;
  user: User;
  isAlreadyVerified: boolean;
  onClose: () => void;
  onVerified: () => void;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

export function VerifyAccountModal({
  isOpen,
  user,
  isAlreadyVerified,
  onClose,
  onVerified,
}: VerifyAccountModalProps) {
  const [hasOpenedFacebook, setHasOpenedFacebook] = useState(false);
  const [hasLikedPage, setHasLikedPage] = useState(false);
  const [fbName, setFbName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [justVerified, setJustVerified] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) {
      setErrorMsg(null);
      setJustVerified(false);
    }
  }, [isOpen]);

  async function handleConfirmVerification(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;

    if (!hasLikedPage) {
      setErrorMsg('Please like our Facebook page and check the confirmation box first.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      await claimFacebookVerification(user, fbName);
      setJustVerified(true);
      onVerified();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Verification failed. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="verify-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-[#1C1014]/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="verify-modal-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#FCF9FA] dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 rounded-2xl shadow-xl overflow-hidden text-[#1C1014] dark:text-zinc-100"
          >
            {/* Header */}
            <div className="px-5 py-4 bg-gradient-to-r from-[#4C0519] via-[#7B1113] to-[#9F1239] text-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <BadgeCheck className="w-5 h-5 fill-sky-400 text-[#4C0519]" aria-hidden="true" />
                <h2 id="verify-modal-title" className="font-serif text-lg font-semibold">
                  Get Verified on ONEWALL
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close verification dialog"
                className="w-9 h-9 rounded-lg hover:bg-white/15 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {isAlreadyVerified || justVerified ? (
              <div className="p-6 text-center space-y-4">
                <div className="w-14 h-14 rounded-2xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800/60 flex items-center justify-center mx-auto">
                  <BadgeCheck className="w-8 h-8 fill-sky-500 text-white" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="font-serif text-xl font-semibold text-[#1C1014] dark:text-zinc-100">
                    You are Verified!
                  </h3>
                  <p className="text-sm text-[#5C434B] dark:text-zinc-300 mt-1.5 leading-relaxed">
                    Your verified badge now appears next to your name across Active Users, Feed
                    posts, Marketplace listings, Suggestions, and Lost &amp; Found.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full py-2.5 min-h-[44px] text-sm font-semibold text-white bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 rounded-xl transition-all cursor-pointer"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleConfirmVerification} className="p-5 sm:p-6 space-y-4">
                <p className="text-sm text-[#5C434B] dark:text-zinc-300 leading-relaxed">
                  To earn your official{' '}
                  <span className="inline-flex items-center gap-1 font-semibold text-sky-700 dark:text-sky-400">
                    <BadgeCheck
                      className="w-4 h-4 fill-sky-500 text-white inline"
                      aria-hidden="true"
                    />
                    Verified
                  </span>{' '}
                  icon on ONEWALL, like our official Facebook community page below:
                </p>

                {/* Step 1: Facebook Page Link */}
                <div className="p-4 bg-white dark:bg-zinc-950 border border-[#E7D5DA] dark:border-zinc-800 rounded-xl space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono font-semibold text-[#4C0519] dark:text-rose-300">
                      Step 1 · Like our Facebook Page
                    </span>
                    {hasOpenedFacebook && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono font-medium text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Opened
                      </span>
                    )}
                  </div>

                  <a
                    href={FACEBOOK_PAGE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setHasOpenedFacebook(true)}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-[#1877F2] hover:bg-[#166FE5] rounded-xl transition-colors"
                  >
                    <ThumbsUp className="w-4 h-4" aria-hidden="true" />
                    <span>Like @Onewallcommunity on Facebook</span>
                    <ExternalLink className="w-3.5 h-3.5 opacity-90" aria-hidden="true" />
                  </a>
                </div>

                {/* Step 2: Confirm Like */}
                <div className="p-4 bg-white dark:bg-zinc-950 border border-[#E7D5DA] dark:border-zinc-800 rounded-xl space-y-3">
                  <span className="block text-xs font-mono font-semibold text-[#4C0519] dark:text-rose-300">
                    Step 2 · Confirm &amp; Claim Badge
                  </span>

                  <label className="flex items-start gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={hasLikedPage}
                      onChange={(e) => {
                        setHasLikedPage(e.target.checked);
                        setErrorMsg(null);
                      }}
                      className="mt-0.5 w-4 h-4 rounded border-[#DEC7CE] dark:border-zinc-700 accent-[#881337] cursor-pointer"
                    />
                    <span className="text-xs sm:text-sm text-[#2D141B] dark:text-zinc-200 leading-snug">
                      I have liked the <strong>ONEWALL Community</strong> Facebook page (
                      <span className="font-mono text-[11px] text-[#6B5058] dark:text-zinc-400">
                        fb.com/Onewallcommunity
                      </span>
                      ).
                    </span>
                  </label>

                  <div>
                    <label
                      htmlFor="fb-verify-name"
                      className="block text-[11px] font-mono text-[#6B5058] dark:text-zinc-400 mb-1"
                    >
                      Your Facebook name (optional)
                    </label>
                    <input
                      id="fb-verify-name"
                      type="text"
                      value={fbName}
                      onChange={(e) => setFbName(e.target.value)}
                      maxLength={80}
                      placeholder="e.g. Juan Dela Cruz"
                      className="w-full px-3 py-2 min-h-[40px] text-sm bg-[#FCF9FA] dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 rounded-lg text-[#1C1014] dark:text-zinc-100 placeholder:text-[#A38A92] dark:placeholder:text-zinc-500 focus:border-[#881337] dark:focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>

                {errorMsg && (
                  <p
                    role="alert"
                    className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 rounded-lg px-3 py-2"
                  >
                    {errorMsg}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 min-h-[44px] text-xs font-medium text-[#5C434B] dark:text-zinc-300 hover:text-[#1C1014] dark:hover:text-white bg-white dark:bg-zinc-800 border border-[#E7D5DA] dark:border-zinc-700 rounded-xl cursor-pointer transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting || !hasLikedPage}
                    className="inline-flex items-center gap-2 px-5 py-2 min-h-[44px] text-sm font-semibold text-white bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 rounded-xl transition-all cursor-pointer disabled:opacity-50"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>Verifying...</span>
                      </>
                    ) : (
                      <>
                        <BadgeCheck className="w-4 h-4" aria-hidden="true" />
                        <span>Get Verified Icon</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
