import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';

export type ToastVariant = 'success' | 'error' | 'info' | 'warning';

export interface ToastInput {
  type?: ToastVariant;
  title: string;
  message?: string;
  durationMs?: number;
}

interface ToastItem extends ToastInput {
  id: string;
  type: ToastVariant;
}

interface ToastContextValue {
  showToast: (input: ToastInput | string) => void;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
});

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (input: ToastInput | string) => {
      const normalized: ToastInput =
        typeof input === 'string' ? { title: input, type: 'info' } : input;
      const id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const item: ToastItem = {
        id,
        type: normalized.type ?? 'info',
        title: normalized.title,
        message: normalized.message,
      };
      setToasts((prev) => [...prev.slice(-3), item]);
      const duration = normalized.durationMs ?? 3200;
      window.setTimeout(() => {
        dismissToast(id);
      }, duration);
    },
    [dismissToast],
  );

  const value = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-5 right-4 left-4 sm:left-auto sm:w-96 z-[80] pointer-events-none flex flex-col gap-2"
        aria-live="polite"
        aria-atomic="true"
      >
        <AnimatePresence>
          {toasts.map((toast) => {
            const palette =
              toast.type === 'success'
                ? 'border-emerald-300/70 dark:border-emerald-700/60 bg-white/85 dark:bg-zinc-900/82 backdrop-blur-xl text-[#1C1014] dark:text-zinc-100'
                : toast.type === 'error'
                  ? 'border-red-300/70 dark:border-red-800/60 bg-white/85 dark:bg-zinc-900/82 backdrop-blur-xl text-red-900 dark:text-red-100'
                  : toast.type === 'warning'
                    ? 'border-amber-300/70 dark:border-amber-800/60 bg-white/85 dark:bg-zinc-900/82 backdrop-blur-xl text-amber-950 dark:text-amber-100'
                    : 'border-white/75 dark:border-white/10 bg-white/85 dark:bg-zinc-900/82 backdrop-blur-xl text-[#1C1014] dark:text-zinc-100';

            const iconNode =
              toast.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              ) : toast.type === 'error' ? (
                <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              ) : toast.type === 'warning' ? (
                <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              ) : (
                <Info className="w-4 h-4 text-[#881337] dark:text-rose-400 shrink-0 mt-0.5" />
              );

            return (
              <motion.div
                key={toast.id}
                initial={{ opacity: 0, y: 12, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.96 }}
                transition={{ duration: 0.18 }}
                className={`pointer-events-auto flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl border shadow-lg ${palette}`}
              >
                {iconNode}
                <div className="min-w-0 flex-1">
                  <p className="text-xs sm:text-sm font-semibold leading-snug">{toast.title}</p>
                  {toast.message && (
                    <p className="text-xs opacity-75 leading-snug mt-0.5">{toast.message}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(toast.id)}
                  aria-label="Dismiss notification"
                  className="p-1 rounded-full opacity-60 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}
