import { CheckCircle2, Download, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  ANDROID_APK_FILENAME,
  ANDROID_APK_SIZE_LABEL,
  downloadAndroidApk,
} from '../lib/apkDownload';
import { useGovernanceState } from '../services/moderationService';
import { AndroidIcon } from './AndroidIcon';

interface AndroidApkDownloadButtonProps {
  variant?: 'login' | 'header' | 'drawer' | 'settings' | 'card';
  className?: string;
}

export function AndroidApkDownloadButton({
  variant = 'login',
  className = '',
}: AndroidApkDownloadButtonProps) {
  const governance = useGovernanceState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    if (!completed) return;
    const timer = window.setTimeout(() => setCompleted(false), 4500);
    return () => window.clearTimeout(timer);
  }, [completed]);

  if (!governance.featureFlags.androidApkDownload) {
    return null;
  }

  async function handleDownload() {
    if (isDownloading) return;
    setIsDownloading(true);
    setCompleted(false);
    setProgress(null);
    try {
      await downloadAndroidApk((pct) => setProgress(pct));
      setCompleted(true);
    } finally {
      setIsDownloading(false);
      setProgress(null);
    }
  }

  const progressText =
    progress !== null ? `Downloading ${progress}%` : 'Downloading APK...';

  if (variant === 'card') {
    return (
      <div
        className={`flex flex-col justify-between gap-3 p-3.5 rounded-xl glass-subtle border border-black/[0.08] dark:border-white/[0.10] ${className}`}
      >
        <div className="flex items-start gap-3">
          <span className="w-10 h-10 rounded-xl bg-emerald-500/12 dark:bg-emerald-500/20 border border-emerald-500/20 dark:border-emerald-400/25 text-[#166534] dark:text-emerald-300 flex items-center justify-center shrink-0">
            {completed ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            ) : (
              <AndroidIcon className="w-5 h-5" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-[#1C1014] dark:text-zinc-100 leading-snug">
              Android App
            </p>
            <p className="text-xs text-[#5C434B] dark:text-zinc-400 leading-snug mt-0.5">
              {completed
                ? `Saved ${ANDROID_APK_FILENAME}`
                : `Native APK package · ${ANDROID_APK_SIZE_LABEL}`}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleDownload()}
          disabled={isDownloading}
          className="w-full h-9 px-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-65"
        >
          {isDownloading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
          ) : completed ? (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{isDownloading ? progressText : completed ? 'Downloaded' : 'Download APK'}</span>
        </button>
      </div>
    );
  }

  if (variant === 'settings') {
    return (
      <div
        className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-3 border-t border-black/[0.08] dark:border-white/[0.10] ${className}`}
      >
        <div className="flex items-start sm:items-center gap-3 min-w-0 sm:flex-1">
          <span className="w-9 h-9 rounded-xl glass-subtle border border-black/[0.07] dark:border-white/[0.10] text-[#166534] dark:text-emerald-400 flex items-center justify-center shrink-0">
            {completed ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            ) : (
              <AndroidIcon className="w-4 h-4" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold leading-snug">Download APK for Android</p>
            <p className="text-xs sm:text-[13px] text-[#4A353C] dark:text-zinc-300 leading-relaxed">
              {completed
                ? `Saved ${ANDROID_APK_FILENAME}`
                : `Install native Android app · ${ANDROID_APK_SIZE_LABEL}`}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleDownload()}
          disabled={isDownloading}
          className="w-full sm:w-auto px-4 py-1.5 min-h-[38px] text-xs font-semibold rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap disabled:opacity-65"
        >
          {isDownloading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
          ) : (
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{isDownloading ? progressText : completed ? 'Downloaded' : 'Download APK'}</span>
        </button>
      </div>
    );
  }

  if (variant === 'drawer') {
    return (
      <button
        type="button"
        onClick={() => void handleDownload()}
        disabled={isDownloading}
        className={`w-full min-h-[44px] px-3 py-2 rounded-xl glass-subtle hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-[#166534] dark:text-emerald-300 flex items-center justify-between gap-2 text-sm font-semibold cursor-pointer transition-colors disabled:opacity-65 ${className}`}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          {isDownloading ? (
            <Loader2 className="w-[18px] h-[18px] animate-spin shrink-0" aria-hidden="true" />
          ) : (
            <AndroidIcon className="w-[18px] h-[18px] shrink-0" />
          )}
          <span className="truncate">
            {isDownloading
              ? progressText
              : completed
                ? `Saved ${ANDROID_APK_FILENAME}`
                : 'Download APK for Android'}
          </span>
        </span>
        <span className="inline-flex items-center gap-1 text-[11px] font-medium opacity-80 shrink-0">
          <span>{ANDROID_APK_SIZE_LABEL}</span>
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
        </span>
      </button>
    );
  }

  if (variant === 'login') {
    return (
      <button
        type="button"
        onClick={() => void handleDownload()}
        disabled={isDownloading}
        className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl glass-subtle hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-[#1C1014] dark:text-zinc-100 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-65 ${className}`}
      >
        {isDownloading ? (
          <Loader2 className="w-4 h-4 animate-spin text-[#881337] dark:text-rose-400 shrink-0" aria-hidden="true" />
        ) : completed ? (
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
        ) : (
          <AndroidIcon className="w-4 h-4 text-[#16A34A] dark:text-emerald-400 shrink-0" />
        )}
        <span>
          {isDownloading
            ? progressText
            : completed
              ? `Saved ${ANDROID_APK_FILENAME}`
              : `Download APK for Android · ${ANDROID_APK_SIZE_LABEL}`}
        </span>
        {!isDownloading && !completed && (
          <Download className="w-3.5 h-3.5 opacity-75 shrink-0" aria-hidden="true" />
        )}
      </button>
    );
  }

  // Header (Dashboard top bar) variant
  return (
    <button
      type="button"
      onClick={() => void handleDownload()}
      disabled={isDownloading}
      title={`Download ONEWALL Android APK (${ANDROID_APK_SIZE_LABEL})`}
      aria-label="Download APK for Android"
      className={`h-9 px-2.5 rounded-full glass-subtle hover:bg-emerald-500/12 text-zinc-700 dark:text-zinc-200 hover:text-emerald-700 dark:hover:text-emerald-300 hover:border-emerald-500/30 inline-flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-65 ${className}`}
    >
      {isDownloading ? (
        <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
      ) : completed ? (
        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
      ) : (
        <AndroidIcon className="w-4 h-4 text-[#16A34A] dark:text-emerald-400 shrink-0" />
      )}
      <span className="hidden min-[1180px]:inline">
        {isDownloading
          ? progress !== null
            ? `${progress}%`
            : 'Downloading...'
          : completed
            ? 'APK Saved'
            : 'Android APK'}
      </span>
    </button>
  );
}
