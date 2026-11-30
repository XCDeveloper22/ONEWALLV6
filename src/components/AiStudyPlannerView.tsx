import { useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { Calendar, Copy, Download, Loader2, CheckCircle2, Clock } from 'lucide-react';
import { formatFormalAcademicText } from '../lib/formalFormat';
import { askOneWallAiAssistantStream } from '../services/aiAssistantService';
import { useToast } from './ToastProvider';

interface AiStudyPlannerViewProps {
  user: User;
}

export function AiStudyPlannerView({ user }: AiStudyPlannerViewProps) {
  const [examName, setExamName] = useState('');
  const [daysUntilExam, setDaysUntilExam] = useState<number>(14);
  const [hoursPerDay, setHoursPerDay] = useState<number>(3);
  const [subjects, setSubjects] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [planOutput, setPlanOutput] = useState<string | null>(null);
  const { showToast } = useToast();

  async function handleGeneratePlan(e: React.FormEvent) {
    e.preventDefault();
    if (!examName.trim() || !subjects.trim()) {
      showToast({ type: 'error', title: 'Fields required', message: 'Please enter exam name and subjects to study.' });
      return;
    }

    setIsGenerating(true);
    try {
      const prompt = `Create a formal, structured daily Academic Study Schedule for: "${examName}".
Timeline: ${daysUntilExam} days remaining.
Available study allocation: ${hoursPerDay} hours per day.
Subjects and Topics to cover:
"""
${subjects}
"""

STRICT FORMATTING AND TONE RULES:
1. Maintain a strictly formal, disciplined academic tone throughout. Avoid casual phrases, contractions, or emojis.
2. Output plain formal text only. Do NOT use Markdown symbols anywhere in your response: no ** or * asterisks, no # heading hashes, and no - dashes or bullet points.
3. Use uppercase section headers, numbered days (DAY 1:, DAY 2:, ... through DAY ${daysUntilExam}:), and numbered tasks (1., 2., 3.) with colons instead of dashes.

Organize the plan into these exact sections:
SECTION 1: STUDY STRATEGY AND MILESTONE OBJECTIVES
SECTION 2: DAILY STUDY SCHEDULE (DAY 1 THROUGH DAY ${daysUntilExam})
SECTION 3: FINAL REVIEW AND EXAMINATION PREPARATION PROTOCOL`;

      setPlanOutput(null);
      const response = await askOneWallAiAssistantStream({
        message: prompt,
        includeProfileContext: false,
        onDelta: (accumulated) => {
          const formatted = formatFormalAcademicText(accumulated);
          if (formatted) {
            setPlanOutput(formatted);
          }
        },
      });

      setPlanOutput(formatFormalAcademicText(response.reply));
      showToast({
        type: 'success',
        title: 'Study Planner Generated',
        message: 'Your formal AI study schedule is ready.',
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Generation Failed',
        message: err instanceof Error ? err.message : 'Could not generate study plan.',
      });
    } finally {
      setIsGenerating(false);
    }
  }

  function handleCopy() {
    if (!planOutput) return;
    navigator.clipboard.writeText(planOutput);
    showToast({ type: 'success', title: 'Copied study plan' });
  }

  function handleDownload() {
    if (!planOutput) return;
    const blob = new Blob([planOutput], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${examName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-study-plan.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToast({ type: 'success', title: 'Downloaded study plan' });
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-violet-50 dark:bg-violet-950/60 border border-violet-200 dark:border-violet-800 flex items-center justify-center text-violet-700 dark:text-violet-300 shrink-0">
            <Calendar className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-[#1C1014] dark:text-zinc-100 font-serif break-words">
              AI Study Planner & Schedule Generator
            </h1>
            <p className="text-xs sm:text-sm text-[#5C434B] dark:text-zinc-400">
              Build a formal daily exam preparation schedule optimized for active recall, time allocation, and syllabus mastery.
            </p>
          </div>
        </div>

        <form onSubmit={handleGeneratePlan} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-1 space-y-1.5">
              <label className="block text-xs font-bold text-[#1C1014] dark:text-zinc-300 uppercase tracking-wider">
                Exam / Goal Name <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                value={examName}
                onChange={(e) => setExamName(e.target.value)}
                placeholder="e.g. Organic Chemistry Midterm"
                className="w-full min-h-[44px] px-4 rounded-xl border border-[#E7D5DA] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm text-[#1C1014] dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-violet-600"
                maxLength={80}
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#1C1014] dark:text-zinc-300 uppercase tracking-wider">
                Days Until Exam
              </label>
              <input
                type="number"
                min={3}
                max={90}
                value={daysUntilExam}
                onChange={(e) => setDaysUntilExam(Number(e.target.value))}
                className="w-full min-h-[44px] px-4 rounded-xl border border-[#E7D5DA] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm text-[#1C1014] dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-violet-600"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#1C1014] dark:text-zinc-300 uppercase tracking-wider">
                Daily Study Hours
              </label>
              <input
                type="number"
                min={1}
                max={12}
                value={hoursPerDay}
                onChange={(e) => setHoursPerDay(Number(e.target.value))}
                className="w-full min-h-[44px] px-4 rounded-xl border border-[#E7D5DA] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm text-[#1C1014] dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-violet-600"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-[#1C1014] dark:text-zinc-300 uppercase tracking-wider">
              Subjects & Syllabus Topics to Cover <span className="text-rose-600">*</span>
            </label>
            <textarea
              value={subjects}
              onChange={(e) => setSubjects(e.target.value)}
              placeholder="List chapters, topics, or paste syllabus outline..."
              rows={4}
              className="w-full p-4 rounded-xl border border-[#E7D5DA] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm text-[#1C1014] dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-violet-600"
            />
          </div>

          <button
            type="submit"
            disabled={isGenerating || !examName.trim() || !subjects.trim()}
            className="w-full min-h-[48px] px-6 rounded-2xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer shadow-md transition-colors"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                <span>Building Formal Study Schedule...</span>
              </>
            ) : (
              <>
                <Clock className="w-5 h-5" aria-hidden="true" />
                <span>Generate AI Study Planner</span>
              </>
            )}
          </button>
        </form>
      </div>

      {planOutput && (
        <div className="bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7D5DA] dark:border-zinc-800 pb-4">
            <div className="flex items-start gap-2 min-w-0 flex-1">
              <CheckCircle2 className="w-5 h-5 text-violet-600 shrink-0 mt-0.5" aria-hidden="true" />
              <h2 className="text-lg font-bold text-[#1C1014] dark:text-zinc-100 font-serif break-words leading-snug">
                Generated Study Schedule: {examName}
              </h2>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopy}
                className="px-4 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer text-[#1C1014] dark:text-zinc-200"
              >
                <Copy className="w-4 h-4" aria-hidden="true" />
                <span>Copy</span>
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="px-4 py-2 rounded-xl bg-violet-50 dark:bg-violet-950/60 hover:bg-violet-100 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer text-violet-700 dark:text-violet-300"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Download .txt</span>
              </button>
            </div>
          </div>

          <div className="max-w-none text-sm text-[#1C1014] dark:text-zinc-200 whitespace-pre-wrap break-words leading-relaxed">
            {planOutput}
          </div>
        </div>
      )}
    </div>
  );
}
