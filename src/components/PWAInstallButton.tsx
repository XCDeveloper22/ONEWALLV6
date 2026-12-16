import { CheckCircle2, Download, Loader2, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useViewport } from '../hooks/useViewport';
import { useGovernanceState } from '../services/moderationService';

interface PWAInstallButtonProps {
  variant?: 'header' | 'drawer' | 'settings' | 'login';
  className?: string;
}

export function PWAInstallButton({ variant = 'header', className = '' }: PWAInstallButtonProps) {
  const governance = useGovernanceState(false);
  const { isInstallable, isInstalled, isIOS, isInstalling, install } = usePWAInstall();
  const viewport = useViewport();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (!governance.featureFlags.pwaInstallPrompt) {
    return null;
  }

  const isMobilePlatform =
    typeof navigator !== 'undefined' &&
    (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
      navigator.userAgent || '',
    ) ||
      (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1));

  // Hide web PWA install prompts on desktop browsers and desktop/tablet viewports
  if (variant === 'header' || viewport.isDesktop || viewport.width >= 768 || !isMobilePlatform) {
    return null;
  }

  if (isInstalled && variant !== 'settings') {
    return null;
  }

  // In header, drawer, and login only show when browser offers install prompt or on iOS Safari
  if (variant !== 'settings' && !isInstallable && !isIOS) {
    return null;
  }

  async function handleClick() {
    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'unavailable') {
        setShowGuideModal(true);
      }
      return;
    }
    setShowGuideModal(true);
  }

  const guideModal = showGuideModal ? (
    <div
      className="fixed inset-0 z-[75] bg-black/45 backdrop-blur-md flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-install-guide-title"
      onClick={() => setShowGuideModal(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm glass-modal rounded-2xl overflow-hidden text-[#1C1014] dark:text-zinc-100"
      >
        <div className="px-5 py-4 bg-gradient-to-r from-[#4C0519] via-[#7B1113] to-[#9F1239] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Smartphone className="w-5 h-5" aria-hidden="true" />
            <h2 id="pwa-install-guide-title" className="font-serif text-base font-semibold">
              Install ONEWALL App
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setShowGuideModal(false)}
            aria-label="Close install instructions"
            className="w-8 h-8 rounded-lg hover:bg-white/15 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-sm">
          {isIOS ? (
            <>
              <p className="text-[#5C434B] dark:text-zinc-300 leading-relaxed">
                Install ONEWALL directly onto your iPhone or iPad home screen for a full-screen app experience:
              </p>
              <ol className="space-y-2.5 text-xs sm:text-sm">
                <li className="flex items-start gap-2.5 p-2.5 rounded-xl glass-subtle">
                  <Share className="w-4 h-4 text-[#881337] dark:text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-2.5 p-2.5 rounded-xl glass-subtle">
                  <PlusSquare className="w-4 h-4 text-[#881337] dark:text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Scroll down and select <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.
                  </span>
                </li>
              </ol>
            </>
          ) : (
            <p className="text-[#5C434B] dark:text-zinc-300 leading-relaxed">
              Use your browser&apos;s address bar install icon or browser menu (&ldquo;Install ONEWALL&rdquo; / &ldquo;Add to Home screen&rdquo;) to run ONEWALL as a standalone app.
            </p>
          )}

          <button
            type="button"
            onClick={() => setShowGuideModal(false)}
            className="w-full min-h-[42px] rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-bold cursor-pointer transition-colors"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  ) : null;

  if (variant === 'settings') {
    return (
      <>
        <div className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-3 border-t border-black/[0.08] dark:border-white/[0.10] ${className}`}>
          <div className="flex items-start sm:items-center gap-3 min-w-0 sm:flex-1">
            <span className="w-9 h-9 rounded-xl glass-subtle border border-black/[0.07] dark:border-white/[0.10] text-[#881337] dark:text-rose-300 flex items-center justify-center shrink-0">
              {isInstalled ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              ) : (
                <Download className="w-4 h-4" aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold leading-snug">Install ONEWALL App</p>
              <p className="text-xs sm:text-[13px] text-[#4A353C] dark:text-zinc-300 leading-relaxed">
                {isInstalled
                  ? 'Running in standalone app mode'
                  : 'Add ONEWALL to your home screen'}
              </p>
            </div>
          </div>
          {isInstalled ? (
            <span className="w-full sm:w-auto text-center px-3.5 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl shrink-0">
              Installed
            </span>
          ) : (
            <button
              type="button"
              onClick={() => void handleClick()}
              disabled={isInstalling}
              className="w-full sm:w-auto px-4 py-1.5 min-h-[38px] text-xs font-semibold rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap disabled:opacity-60"
            >
              {isInstalling ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{isInstalling ? 'Installing...' : 'Install'}</span>
            </button>
          )}
        </div>
        {guideModal}
      </>
    );
  }

  if (variant === 'drawer') {
    return (
      <>
        <button
          type="button"
          onClick={() => void handleClick()}
          disabled={isInstalling}
          className={`w-full min-h-[44px] px-3 py-2 rounded-xl glass-subtle hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-[#881337] dark:text-rose-300 flex items-center justify-between gap-2 text-sm font-semibold cursor-pointer transition-colors disabled:opacity-60 ${className}`}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            {isInstalling ? (
              <Loader2 className="w-[18px] h-[18px] animate-spin shrink-0" aria-hidden="true" />
            ) : (
              <Download className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">Install ONEWALL App</span>
          </span>
        </button>
        {guideModal}
      </>
    );
  }

  if (variant === 'login') {
    return (
      <>
        <button
          type="button"
          onClick={() => void handleClick()}
          disabled={isInstalling}
          className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-xl glass-subtle hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-[#4C0519] dark:text-rose-300 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 ${className}`}
        >
          {isInstalling ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
          ) : (
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>Install ONEWALL App</span>
        </button>
        {guideModal}
      </>
    );
  }

  // Header variant
  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        disabled={isInstalling}
        title="Install ONEWALL App"
        aria-label="Install ONEWALL App"
        className={`h-9 px-2.5 rounded-full glass-subtle hover:bg-emerald-500/12 text-zinc-700 dark:text-zinc-200 hover:text-emerald-700 dark:hover:text-emerald-300 hover:border-emerald-500/30 inline-flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60 ${className}`}
      >
        {isInstalling ? (
          <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
        ) : (
          <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
        )}
        <span className="hidden min-[1180px]:inline">Install App</span>
      </button>
      {guideModal}
    </>
  );
}
