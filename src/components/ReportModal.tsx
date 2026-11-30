import { Flag, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import {
  type ReportTargetType,
  submitCommunityReport,
} from '../services/moderationService';
import { useToast } from './ToastProvider';

export interface ReportTargetRequest {
  targetType: ReportTargetType;
  targetId: string;
  targetAuthorId: string;
  targetAuthorName: string;
  targetExcerpt: string;
}

interface ReportModalProps {
  target: ReportTargetRequest | null;
  reporterId: string;
  reporterName: string;
  onClose: () => void;
}

const REPORT_REASONS = [
  'Spam or unwanted commercial content',
  'Harassment, bullying, or personal attacks',
  'Hate speech or discriminatory abuse',
  'Inappropriate or explicit media',
  'Privacy violation or sharing personal info',
  'Misinformation or impersonation',
];

export function ReportModal({
  target,
  reporterId,
  reporterName,
  onClose,
}: ReportModalProps) {
  const { showToast } = useToast();
  const [selectedReason, setSelectedReason] = useState(REPORT_REASONS[0]);
  const [details, setDetails] = useState('');

  if (!target) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const combined = details.trim()
      ? `${selectedReason} — ${details.trim()}`
      : selectedReason;

    submitCommunityReport({
      targetType: target.targetType,
      targetId: target.targetId,
      targetAuthorId: target.targetAuthorId,
      targetAuthorName: target.targetAuthorName,
      targetExcerpt: target.targetExcerpt.slice(0, 220),
      reason: combined,
      reporterId,
      reporterName,
    });

    showToast({
      type: 'success',
      title: 'Report submitted',
      message: 'Thank you. ONEWALL moderators will review this report.',
    });
    setDetails('');
    onClose();
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 z-[75] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-label="Report content or account"
      >
        <motion.form
          onSubmit={handleSubmit}
          onClick={(e) => e.stopPropagation()}
          initial={{ opacity: 0, scale: 0.96, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 8 }}
          className="w-full max-w-md rounded-2xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 shadow-2xl overflow-hidden text-[#1C1014] dark:text-zinc-100"
        >
          <div className="px-4 py-3.5 border-b border-[#F3E8EB] dark:border-zinc-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-full bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 flex items-center justify-center">
                <Flag className="w-4 h-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-sm font-bold">
                  Report {target.targetType === 'account' ? 'Account' : target.targetType}
                </h2>
                <p className="text-[11px] text-[#5C434B] dark:text-zinc-400 truncate max-w-[230px]">
                  {target.targetAuthorName}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close report dialog"
              className="w-8 h-8 rounded-full hover:bg-[#F7EFF2] dark:hover:bg-zinc-800 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="p-4 space-y-3">
            {target.targetExcerpt && (
              <div className="px-3 py-2 rounded-xl bg-[#FCF9FA] dark:bg-zinc-950 border border-[#E7D5DA] dark:border-zinc-800 text-xs text-[#5C434B] dark:text-zinc-400 line-clamp-2">
                “{target.targetExcerpt}”
              </div>
            )}

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[#5C434B] dark:text-zinc-300">
                Select a reason
              </p>
              <div className="space-y-1">
                {REPORT_REASONS.map((reason) => (
                  <label
                    key={reason}
                    className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-xs cursor-pointer transition-colors ${
                      selectedReason === reason
                        ? 'border-[#881337] bg-[#881337]/5 dark:border-rose-500 dark:bg-rose-950/30 font-semibold'
                        : 'border-[#E7D5DA] dark:border-zinc-800 hover:bg-[#FCF9FA] dark:hover:bg-zinc-800/60'
                    }`}
                  >
                    <input
                      type="radio"
                      name="reportReason"
                      checked={selectedReason === reason}
                      onChange={() => setSelectedReason(reason)}
                      className="accent-[#881337]"
                    />
                    <span>{reason}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#5C434B] dark:text-zinc-300 mb-1">
                Additional context (optional)
              </label>
              <textarea
                rows={2}
                maxLength={300}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Describe what happened..."
                className="w-full px-3 py-2 text-xs rounded-xl bg-[#FCF9FA] dark:bg-zinc-950 border border-[#E7D5DA] dark:border-zinc-800 focus:border-[#881337] focus:outline-none resize-none"
              />
            </div>
          </div>

          <div className="px-4 py-3 border-t border-[#F3E8EB] dark:border-zinc-800 bg-[#FCF9FA] dark:bg-zinc-950 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold text-[#5C434B] dark:text-zinc-300 hover:bg-[#EFE2E6] dark:hover:bg-zinc-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-red-600 hover:bg-red-700 cursor-pointer"
            >
              Submit Report
            </button>
          </div>
        </motion.form>
      </motion.div>
    </AnimatePresence>
  );
}
