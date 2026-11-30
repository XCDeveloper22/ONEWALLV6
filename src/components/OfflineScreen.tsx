import { Loader2, RefreshCw, WifiOff } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { OnewallLogo } from './OnewallLogo';

export function OfflineScreen() {
  const { isOnline, isChecking, recheckConnection } = useOnlineStatus();
  const [dismissedToBar, setDismissedToBar] = useState(false);
  const [retryFeedback, setRetryFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (isOnline) {
      setDismissedToBar(false);
      setRetryFeedback(null);
    }
  }, [isOnline]);

  async function handleRetry() {
    setRetryFeedback(null);
    const backOnline = await recheckConnection();
    if (!backOnline) {
      setRetryFeedback('Still offline. Check Wi-Fi or mobile data and try again.');
    }
  }

  return (
    <AnimatePresence>
      {!isOnline && !dismissedToBar && (
        <motion.div
          key="onewall-offline-screen"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[80] bg-[#FCF9FA] dark:bg-zinc-950 text-[#1C1014] dark:text-zinc-100 flex items-center justify-center px-5 py-8"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="offline-screen-title"
        >
          <div className="max-w-md w-full bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 rounded-2xl p-6 sm:p-8 shadow-xl text-center space-y-5">
            <div className="flex justify-center">
              <OnewallLogo size="sm" />
            </div>

            <div className="w-16 h-16 mx-auto rounded-2xl bg-[#F7EFF2] dark:bg-rose-950/50 border border-[#E7D5DA] dark:border-rose-900/60 text-[#881337] dark:text-rose-400 flex items-center justify-center">
              <WifiOff className="w-8 h-8" aria-hidden="true" />
            </div>

            <div className="space-y-2">
              <h1
                id="offline-screen-title"
                className="font-serif text-2xl font-bold text-[#1C1014] dark:text-zinc-100"
              >
                Connection lost
              </h1>
              <p className="text-sm text-[#5C434B] dark:text-zinc-300 leading-relaxed">
                ONEWALL can&apos;t reach the network right now. Your live chats, feed updates, and calls will reconnect automatically once your internet is back.
              </p>
              {retryFeedback && (
                <p className="text-xs font-medium text-[#881337] dark:text-rose-400 pt-1">
                  {retryFeedback}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => void handleRetry()}
                disabled={isChecking}
                className="w-full min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-all whitespace-nowrap disabled:opacity-65"
              >
                {isChecking ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                ) : (
                  <RefreshCw className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                <span>{isChecking ? 'Checking connection...' : 'Retry Connection'}</span>
              </button>

              <button
                type="button"
                onClick={() => setDismissedToBar(true)}
                className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#F7EFF2] dark:bg-zinc-800 hover:bg-[#EFE2E6] dark:hover:bg-zinc-700 text-[#4C0519] dark:text-zinc-200 text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap"
              >
                Browse cached content offline
              </button>
            </div>
          </div>
        </motion.div>
      )}

      {!isOnline && dismissedToBar && (
        <motion.div
          key="onewall-offline-bar"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 16 }}
          transition={{ duration: 0.2 }}
          className="fixed bottom-3 left-3 right-3 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-lg z-[75] px-4 py-2.5 rounded-2xl bg-[#4C0519] dark:bg-zinc-900 text-white border border-rose-300/30 dark:border-zinc-700 shadow-xl flex items-center justify-between gap-3"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <WifiOff className="w-4 h-4 text-rose-200 shrink-0" aria-hidden="true" />
            <span className="text-xs font-medium truncate">
              You are offline · Reconnecting when network returns
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleRetry()}
            disabled={isChecking}
            className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap disabled:opacity-60"
          >
            {isChecking ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>Retry</span>
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
