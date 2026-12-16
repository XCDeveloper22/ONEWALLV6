import { Check, Copy, Database, RefreshCw } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import { SOCIAL_SETUP_SQL, type SocialSetupReason } from '../services/socialService';

interface SocialSetupCardProps {
  reason: SocialSetupReason;
  featureName: string;
  isOwner?: boolean;
  onRetry: () => void;
}

export function SocialSetupCard({
  reason,
  featureName,
  isOwner = false,
  onRetry,
}: SocialSetupCardProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(SOCIAL_SETUP_SQL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  if (!isOwner) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex-1 overflow-y-auto px-4 sm:px-6 py-8 flex items-center justify-center"
      >
        <div className="max-w-md w-full glass-modal rounded-2xl p-6 sm:p-8 space-y-4 text-center">
          <div className="w-11 h-11 mx-auto rounded-xl bg-gradient-to-br from-[#580B1F] to-[#9F1239] text-white flex items-center justify-center">
            <Database className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-serif text-xl font-semibold text-[#1C1014] dark:text-zinc-100">
              {featureName} Unavailable
            </h2>
            <p className="text-sm text-[#5C434B] dark:text-zinc-300 leading-relaxed">
              This section is currently being prepared by the administrator. Please check back soon.
            </p>
          </div>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 rounded-xl transition-all cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex-1 overflow-y-auto px-4 sm:px-6 py-8 flex items-center justify-center"
    >
      <div className="max-w-xl w-full glass-modal rounded-2xl p-5 sm:p-8 space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#580B1F] to-[#9F1239] text-white flex items-center justify-center shrink-0">
            <Database className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#1C1014] dark:text-zinc-100 mb-1">
              {reason === 'permission_denied'
                ? `Grant ${featureName} permissions in Supabase`
                : `Enable ${featureName} in Supabase`}
            </h2>
            <p className="text-sm text-[#5C434B] dark:text-zinc-300 leading-relaxed">
              Run this SQL once in your Supabase SQL Editor to enable User Profiles, Follows &amp;
              Friends, Private Messages, Post Reactions &amp; Comments, and Live Notifications:
            </p>
          </div>
        </div>

        <div className="relative">
          <pre className="p-4 bg-[#240912] text-rose-50 text-xs font-mono rounded-xl overflow-x-auto leading-relaxed max-h-64 sm:max-h-72">
            {SOCIAL_SETUP_SQL}
          </pre>
          <button
            type="button"
            onClick={handleCopy}
            className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-rose-100 bg-[#4C0519] hover:bg-[#6D102A] rounded-lg transition-colors cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copy SQL</span>
              </>
            )}
          </button>
        </div>

        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 rounded-lg transition-all cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" aria-hidden="true" />
          <span>I ran the SQL — Retry</span>
        </button>
      </div>
    </motion.div>
  );
}
