import { CheckCircle2, Download, Monitor } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  DESKTOP_DOWNLOAD_FILENAME,
  DESKTOP_DOWNLOAD_PROXY_PATH,
  DESKTOP_DOWNLOAD_SIZE_LABEL,
} from '../lib/desktopDownload';

interface DesktopAppDownloadButtonProps {
  variant?: 'login' | 'header' | 'drawer' | 'settings' | 'card';
  className?: string;
}

export function DesktopAppDownloadButton({
  variant = 'login',
  className = '',
}: DesktopAppDownloadButtonProps) {
  const [started, setStarted] = useState(false);

  useEffect(() => {
    if (!started) return;
    const timer = window.setTimeout(() => setStarted(false), 4500);
    return () => window.clearTimeout(timer);
  }, [started]);

  function handleClick() {
    setStarted(true);
  }

  if (variant === 'card') {
    return (
      <div
        className={`flex flex-col justify-between gap-3 p-3.5 rounded-xl glass-subtle border border-black/[0.08] dark:border-white/[0.10] ${className}`}
      >
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-xl bg-[#881337]/10 dark:bg-rose-500/20 border border-[#881337]/15 dark:border-rose-400/25 text-[#881337] dark:text-rose-300 flex items-center justify-center shrink-0">
            {started ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            ) : (
              <Monitor className="w-5 h-5" aria-hidden="true" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-[#1C1014] dark:text-zinc-100 leading-snug">
              Desktop App
            </p>
            <p className="text-xs text-[#5C434B] dark:text-zinc-400 leading-snug mt-0.5">
              Windows installer (.exe) · {DESKTOP_DOWNLOAD_SIZE_LABEL}
            </p>
          </div>
        </div>
        <a
          href={DESKTOP_DOWNLOAD_PROXY_PATH}
          download={DESKTOP_DOWNLOAD_FILENAME}
          rel="noopener noreferrer"
          onClick={handleClick}
          className="w-full h-9 px-3.5 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
        >
          {started ? (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{started ? 'Downloading...' : 'Download Desktop'}</span>
        </a>
      </div>
    );
  }

  if (variant === 'settings') {
    return (
      <div
        className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-3 border-t border-black/[0.08] dark:border-white/[0.10] ${className}`}
      >
        <div className="flex items-start sm:items-center gap-3 min-w-0 sm:flex-1">
          <span className="w-9 h-9 rounded-xl glass-subtle border border-black/[0.07] dark:border-white/[0.10] text-[#881337] dark:text-rose-300 flex items-center justify-center shrink-0">
            {started ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            ) : (
              <Monitor className="w-4 h-4" aria-hidden="true" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold leading-snug">Download Desktop</p>
            <p className="text-xs sm:text-[13px] text-[#4A353C] dark:text-zinc-300 leading-relaxed">
              {started
                ? `Downloading ${DESKTOP_DOWNLOAD_FILENAME}...`
                : `Windows installer (.exe) · ${DESKTOP_DOWNLOAD_SIZE_LABEL}`}
            </p>
          </div>
        </div>
        <a
          href={DESKTOP_DOWNLOAD_PROXY_PATH}
          download={DESKTOP_DOWNLOAD_FILENAME}
          rel="noopener noreferrer"
          onClick={handleClick}
          className="w-full sm:w-auto px-4 py-1.5 min-h-[38px] text-xs font-semibold rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
        >
          {started ? (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{started ? 'Downloading' : 'Download Desktop'}</span>
        </a>
      </div>
    );
  }

  if (variant === 'drawer') {
    return (
      <a
        href={DESKTOP_DOWNLOAD_PROXY_PATH}
        download={DESKTOP_DOWNLOAD_FILENAME}
        rel="noopener noreferrer"
        onClick={handleClick}
        className={`w-full min-h-[44px] px-3 py-2 rounded-xl glass-subtle hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-[#881337] dark:text-rose-300 flex items-center justify-between gap-2 text-sm font-semibold cursor-pointer transition-colors ${className}`}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          {started ? (
            <CheckCircle2 className="w-[18px] h-[18px] text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
          ) : (
            <Monitor className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
          )}
          <span className="truncate">
            {started ? `Downloading ${DESKTOP_DOWNLOAD_FILENAME}` : 'Download Desktop'}
          </span>
        </span>
        <span className="inline-flex items-center gap-1 text-[11px] font-medium opacity-80 shrink-0">
          <span>{DESKTOP_DOWNLOAD_SIZE_LABEL}</span>
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
        </span>
      </a>
    );
  }

  if (variant === 'login') {
    return (
      <a
        href={DESKTOP_DOWNLOAD_PROXY_PATH}
        download={DESKTOP_DOWNLOAD_FILENAME}
        rel="noopener noreferrer"
        onClick={handleClick}
        className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl glass-subtle hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-[#1C1014] dark:text-zinc-100 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${className}`}
      >
        {started ? (
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
        ) : (
          <Monitor className="w-4 h-4 text-[#881337] dark:text-rose-400 shrink-0" aria-hidden="true" />
        )}
        <span>
          {started
            ? 'Download started'
            : `Download Desktop · ${DESKTOP_DOWNLOAD_SIZE_LABEL}`}
        </span>
        {!started && <Download className="w-3.5 h-3.5 opacity-75 shrink-0" aria-hidden="true" />}
      </a>
    );
  }

  // Header (Dashboard top bar) variant
  return (
    <a
      href={DESKTOP_DOWNLOAD_PROXY_PATH}
      download={DESKTOP_DOWNLOAD_FILENAME}
      rel="noopener noreferrer"
      onClick={handleClick}
      title={`Download ONEWALL Desktop (${DESKTOP_DOWNLOAD_FILENAME} · ${DESKTOP_DOWNLOAD_SIZE_LABEL})`}
      aria-label="Download Desktop"
      className={`h-9 px-2.5 rounded-full glass-subtle hover:bg-[#881337]/10 dark:hover:bg-rose-500/15 text-zinc-700 dark:text-zinc-200 hover:text-[#881337] dark:hover:text-rose-300 hover:border-[#881337]/30 inline-flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${className}`}
    >
      {started ? (
        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
      ) : (
        <Monitor className="w-4 h-4 text-[#881337] dark:text-rose-400 shrink-0" aria-hidden="true" />
      )}
      <span className="hidden min-[1180px]:inline">
        {started ? 'Downloading' : 'Download Desktop'}
      </span>
    </a>
  );
}
