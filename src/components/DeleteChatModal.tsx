import { Check, Loader2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';

export type DeleteChatMode = 'delete' | 'clear';

interface DeleteChatModalProps {
  isOpen: boolean;
  mode?: DeleteChatMode;
  partnerName: string;
  partnerAvatar: string | null;
  ownSentCount: number;
  isDeleting: boolean;
  onCancel: () => void;
  onConfirm: (alsoDeleteForPartner: boolean) => void;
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

export function DeleteChatModal({
  isOpen,
  mode = 'delete',
  partnerName,
  partnerAvatar,
  ownSentCount,
  isDeleting,
  onCancel,
  onConfirm,
}: DeleteChatModalProps) {
  const [alsoDeleteForPartner, setAlsoDeleteForPartner] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setAlsoDeleteForPartner(false);
    }
  }, [isOpen, partnerName, mode]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isDeleting) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isDeleting, onCancel]);

  const isClearMode = mode === 'clear';
  const titleText = isClearMode ? 'Clear history' : 'Delete chat';
  const actionLabel = isClearMode ? 'Clear History' : 'Delete Chat';

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={() => {
            if (!isDeleting) onCancel();
          }}
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-chat-modal-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[344px] bg-white dark:bg-[#1C1B1F] border border-black/[0.08] dark:border-white/[0.1] rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="px-5 pt-5 pb-3.5 space-y-3.5">
              {/* Telegram-style compact header with partner avatar */}
              <div className="flex items-center gap-3 min-w-0">
                {partnerAvatar ? (
                  <img
                    src={partnerAvatar}
                    alt={partnerName}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-full object-cover border border-black/10 dark:border-white/15 shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#580B1F] to-[#9F1239] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    {getInitials(partnerName)}
                  </div>
                )}
                <h2
                  id="delete-chat-modal-title"
                  className="text-[17px] font-semibold text-[#1C1014] dark:text-zinc-100 truncate"
                >
                  {titleText}
                </h2>
              </div>

              <p className="text-[14px] leading-relaxed text-[#3A282E] dark:text-zinc-300">
                {isClearMode
                  ? `Are you sure you want to clear your chat history with `
                  : `Are you sure you want to delete the chat with `}
                <span className="font-semibold text-[#1C1014] dark:text-white">{partnerName}</span>?
              </p>

              {/* Signature Telegram "Also delete for [Partner]" checkbox */}
              {ownSentCount > 0 && (
                <div className="space-y-1.5 pt-0.5">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={alsoDeleteForPartner}
                    disabled={isDeleting}
                    onClick={() => setAlsoDeleteForPartner((prev) => !prev)}
                    className="w-full flex items-center gap-3 py-1.5 px-1 -mx-1 rounded-xl hover:bg-black/[0.04] dark:hover:bg-white/[0.05] text-left cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    <span
                      className={`w-[18px] h-[18px] rounded-[5px] flex items-center justify-center border transition-colors shrink-0 ${
                        alsoDeleteForPartner
                          ? 'bg-[#881337] border-[#881337] text-white'
                          : 'border-black/30 dark:border-white/30 bg-transparent'
                      }`}
                    >
                      {alsoDeleteForPartner && <Check className="w-3 h-3 stroke-[3]" aria-hidden="true" />}
                    </span>
                    <span className="text-[13.5px] font-medium text-[#1C1014] dark:text-zinc-200 leading-snug">
                      Also delete for {partnerName}
                    </span>
                  </button>
                  {alsoDeleteForPartner && (
                    <p className="text-[12px] text-[#6B5058] dark:text-zinc-400 pl-[30px] leading-snug">
                      Permanently deletes your {ownSentCount} sent{' '}
                      {ownSentCount === 1 ? 'message' : 'messages'} for both sides. This cannot be
                      undone.
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Telegram-style flat right-aligned action buttons */}
            <div className="px-4 pb-3.5 pt-1 flex items-center justify-end gap-1.5">
              <button
                type="button"
                disabled={isDeleting}
                onClick={onCancel}
                className="px-3.5 py-2 min-h-[36px] rounded-xl text-[13.5px] font-semibold text-[#5C434B] dark:text-zinc-300 hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => onConfirm(alsoDeleteForPartner)}
                className="px-3.5 py-2 min-h-[36px] rounded-xl text-[13.5px] font-semibold text-red-600 dark:text-red-400 hover:bg-red-500/10 inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
              >
                {isDeleting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    <span>{isClearMode ? 'Clearing...' : 'Deleting...'}</span>
                  </>
                ) : (
                  <span>{actionLabel}</span>
                )}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
