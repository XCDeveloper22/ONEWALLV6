import { ArrowLeft, Compass, Home, MessageCircle, Users } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect } from 'react';
import { useViewport } from '../hooks/useViewport';
import { syncNotFoundMetadata } from '../lib/seo';
import type { WorkspaceSection } from '../types/presence';
import { OnewallLogo } from './OnewallLogo';

interface NotFoundViewProps {
  pathname: string;
  isAuthenticated: boolean;
  onNavigateSection: (section: WorkspaceSection) => void;
  onGoBack: () => void;
}

export function NotFoundView({
  pathname,
  isAuthenticated,
  onNavigateSection,
  onGoBack,
}: NotFoundViewProps) {
  const viewport = useViewport();

  useEffect(() => {
    syncNotFoundMetadata();
  }, []);

  return (
    <motion.main
      key="onewall-404"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      style={{ minHeight: `${viewport.visualHeight}px` }}
      className="w-full bg-[#FCF9FA] dark:bg-zinc-950 text-[#1C1014] dark:text-zinc-100 flex flex-col items-center justify-center px-4 py-10"
    >
      <div className="max-w-lg w-full bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 rounded-2xl p-6 sm:p-8 shadow-sm text-center space-y-6">
        <div className="flex justify-center">
          <OnewallLogo size="md" />
        </div>

        <div className="space-y-2">
          <p className="font-mono text-5xl sm:text-6xl font-bold tracking-tight text-[#881337] dark:text-rose-400 tabular-nums">
            404
          </p>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#1C1014] dark:text-zinc-100">
            Page not found
          </h1>
          <p className="text-sm text-[#5C434B] dark:text-zinc-300 leading-relaxed">
            The ONEWALL page you requested doesn&apos;t exist or may have been moved.
          </p>
          {pathname && (
            <p className="inline-block max-w-full truncate px-3 py-1.5 rounded-lg bg-[#FCF9FA] dark:bg-zinc-950 border border-[#E7D5DA] dark:border-zinc-800 font-mono text-xs text-[#6B5058] dark:text-zinc-400">
              {pathname}
            </p>
          )}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigateSection('feed')}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-all whitespace-nowrap"
          >
            <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{isAuthenticated ? 'Back to ONEWALL Feed' : 'Back to ONEWALL Sign In'}</span>
          </button>

          <button
            type="button"
            onClick={onGoBack}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#F7EFF2] dark:bg-zinc-800 hover:bg-[#EFE2E6] dark:hover:bg-zinc-700 text-[#4C0519] dark:text-zinc-100 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Go Back</span>
          </button>
        </div>

        {isAuthenticated && (
          <div className="pt-4 border-t border-[#E7D5DA] dark:border-zinc-800 space-y-2.5">
            <p className="text-xs font-mono font-semibold uppercase tracking-wider text-[#6B5058] dark:text-zinc-400 flex items-center justify-center gap-1.5">
              <Compass className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
              <span>Quick Destinations</span>
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onNavigateSection('messages')}
                className="min-h-[40px] px-3 rounded-xl bg-[#FCF9FA] dark:bg-zinc-950 hover:bg-[#F7EFF2] dark:hover:bg-zinc-800 border border-[#E7D5DA] dark:border-zinc-800 text-[13px] font-semibold text-[#1C1014] dark:text-zinc-100 inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                <span>Messages</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateSection('online')}
                className="min-h-[40px] px-3 rounded-xl bg-[#FCF9FA] dark:bg-zinc-950 hover:bg-[#F7EFF2] dark:hover:bg-zinc-800 border border-[#E7D5DA] dark:border-zinc-800 text-[13px] font-semibold text-[#1C1014] dark:text-zinc-100 inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Users className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                <span>Online</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </motion.main>
  );
}
