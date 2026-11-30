import { Check, Code2, Copy, Database, RefreshCw, X } from 'lucide-react';
import { motion } from 'motion/react';
import { useState } from 'react';
import aiReviewerEdgeSource from '../../supabase/functions/ai-reviewer/index.ts?raw';
import { AI_REVIEWER_SETUP_SQL, type ReviewerSetupReason } from '../services/reviewerService';

interface ReviewerSetupCardProps {
  reason: ReviewerSetupReason;
  onRetry: () => void;
}

export function ReviewerSetupCard({ reason, onRetry }: ReviewerSetupCardProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(AI_REVIEWER_SETUP_SQL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex-1 overflow-y-auto px-4 sm:px-6 py-8 flex items-center justify-center"
    >
      <div className="max-w-2xl w-full bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 rounded-2xl p-5 sm:p-8 space-y-5 shadow-xs">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
            <Database className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#1C1014] dark:text-zinc-100 mb-1">
              {reason === 'permission_denied'
                ? 'Update AI Reviewer permissions in Supabase'
                : 'Initialize AI Reviewer in Supabase'}
            </h2>
            <p className="text-sm text-[#5C434B] dark:text-zinc-300 leading-relaxed">
              Copy and run this SQL once in your Supabase Dashboard SQL Editor to create the private study storage bucket, saved materials tables, and row-level security policies:
            </p>
          </div>
        </div>

        <div className="relative">
          <pre className="p-4 bg-zinc-950 text-emerald-50 text-xs font-mono rounded-xl overflow-x-auto leading-relaxed max-h-72 border border-zinc-800">
            {AI_REVIEWER_SETUP_SQL}
          </pre>
          <button
            type="button"
            onClick={handleCopy}
            className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copied SQL</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copy SQL</span>
              </>
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[#6F545D] dark:text-zinc-400">
            Also deploy the <code className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 font-mono">ai-reviewer</code> Edge Function using your existing <code className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 font-mono">AI_API_KEY</code> secret.
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>I ran the SQL — Retry</span>
          </button>
        </div>
      </div>
    </motion.div>
  );
}

interface EdgeFunctionDeployCardProps {
  onRetry: () => void;
  onDismiss: () => void;
}

export function EdgeFunctionDeployCard({ onRetry, onDismiss }: EdgeFunctionDeployCardProps) {
  const [copiedCode, setCopiedCode] = useState(false);

  async function handleCopyCode() {
    try {
      await navigator.clipboard.writeText(aiReviewerEdgeSource);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2400);
    } catch {
      setCopiedCode(false);
    }
  }

  return (
    <div className="p-4 sm:p-5 rounded-2xl bg-amber-50/90 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-800/80 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0">
            <Code2 className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-base font-bold text-amber-950 dark:text-amber-100">
              Deploy <code className="font-mono">ai-reviewer</code> in Supabase Dashboard
            </h3>
            <p className="text-xs sm:text-sm text-amber-900 dark:text-amber-200/90 mt-0.5 leading-relaxed">
              Your study files are ready, and the <code className="font-mono font-semibold">ai-reviewer</code> Edge Function just needs to be pasted into your Supabase Dashboard once (no CLI needed):
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss Edge Function setup guide"
          className="w-8 h-8 rounded-lg hover:bg-amber-200/60 dark:hover:bg-amber-900/50 text-amber-900 dark:text-amber-200 flex items-center justify-center shrink-0 cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <ol className="list-decimal pl-5 space-y-1 text-xs sm:text-sm text-amber-950 dark:text-amber-100">
        <li>Open your <strong>Supabase Dashboard</strong> → <strong>Edge Functions</strong> → <strong>Create a new function</strong>.</li>
        <li>Name the function <code className="px-1.5 py-0.5 rounded bg-white/80 dark:bg-zinc-900 font-mono font-bold">ai-reviewer</code>.</li>
        <li>Click <strong>Copy Function Code</strong> below, replace everything in the Dashboard editor, and click <strong>Save &amp; Deploy</strong>.</li>
        <li>Confirm <code className="px-1.5 py-0.5 rounded bg-white/80 dark:bg-zinc-900 font-mono font-bold">AI_API_KEY</code> is saved under <strong>Edge Function Secrets</strong> (same key as <code className="font-mono">ai-assistant</code>).</li>
      </ol>

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={() => void handleCopyCode()}
          className="min-h-[42px] px-4 rounded-xl bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
        >
          {copiedCode ? (
            <>
              <Check className="w-4 h-4 text-emerald-400 dark:text-emerald-600" aria-hidden="true" />
              <span>Copied index.ts Code</span>
            </>
          ) : (
            <>
              <Copy className="w-4 h-4" aria-hidden="true" />
              <span>Copy ai-reviewer Code (index.ts)</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onRetry}
          className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
        >
          <RefreshCw className="w-4 h-4" aria-hidden="true" />
          <span>I Deployed It — Retry Now</span>
        </button>
      </div>
    </div>
  );
}
