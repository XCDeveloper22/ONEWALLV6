import { Loader2, Trash2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';

interface DeleteChatModalProps {
  isOpen: boolean;
  partnerName: string;
  partnerAvatar: string | null;
  ownSentCount: number;
  isDeleting: boolean;
  onCancel: () => void;
  onConfirm: (alsoDeleteSent: boolean) => void;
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
  partnerName,
  partnerAvatar,
  ownSentCount,
  isDeleting,
  onCancel,
  onConfirm,
}: DeleteChatModalProps) {
  const [alsoDeleteSent, setAlsoDeleteSent] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setAlsoDeleteSent(false);
    }
  }, [isOpen, partnerName]);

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

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => {
            if (!isDeleting) onCancel();
          }}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-chat-modal-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-[#E7D5DA] dark:border-zinc-800">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </div>
                <h2
                  id="delete-chat-modal-title"
                  className="font-serif text-base font-bold text-[#1C1014] dark:text-zinc-100 truncate"
                >
                  Delete Chat
                </h2>
              </div>
              <button
                type="button"
                disabled={isDeleting}
                onClick={onCancel}
                aria-label="Close"
                className="w-8 h-8 rounded-full hover:bg-[#F7EFF2] dark:hover:bg-zinc-800 text-[#5C434B] dark:text-zinc-400 flex items-center justify-center cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="px-5 py-4 space-y-4">
              <div className="flex items-center gap-3">
                {partnerAvatar ? (
                  <img
                    src={partnerAvatar}
                    alt={partnerName}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-full object-cover border border-[#DEC7CE] dark:border-zinc-700 shrink-0"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-full bg-gradient-to-br from-[#580B1F] to-[#9F1239] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    {getInitials(partnerName)}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#1C1014] dark:text-zinc-100 truncate">
                    Delete chat with {partnerName}?
                  </p>
                  <p className="text-xs text-[#5C434B] dark:text-zinc-400">
                    Removes this conversation from your Chats list.
                  </p>
                </div>
              </div>

              <p className="text-xs leading-relaxed text-[#5C434B] dark:text-zinc-400">
                Once you delete your copy of this conversation, it cannot be undone. New messages
                sent later will start a fresh chat.
              </p>

              {ownSentCount > 0 && (
                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#FCF9FA] dark:bg-zinc-950 border border-[#E7D5DA] dark:border-zinc-800 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={alsoDeleteSent}
                    disabled={isDeleting}
                    onChange={(e) => setAlsoDeleteSent(e.target.checked)}
                    className="mt-0.5 rounded border-[#DEC7CE] text-[#881337] focus:ring-[#881337] cursor-pointer"
                  />
                  <span className="text-xs text-[#1C1014] dark:text-zinc-200 leading-snug">
                    Also permanently unsend my {ownSentCount} sent{' '}
                    {ownSentCount === 1 ? 'message' : 'messages'} for both sides
                  </span>
                </label>
              )}
            </div>

            <div className="px-5 py-3.5 bg-[#FCF9FA] dark:bg-zinc-950 border-t border-[#E7D5DA] dark:border-zinc-800 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={onCancel}
                className="px-4 py-2 min-h-[38px] rounded-xl text-xs font-semibold text-[#5C434B] dark:text-zinc-300 hover:bg-[#EFE2E6] dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => onConfirm(alsoDeleteSent)}
                className="px-4 py-2 min-h-[38px] rounded-xl text-xs font-semibold bg-red-600 hover:bg-red-700 text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
              >
                {isDeleting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Delete chat</span>
                  </>
                )}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
