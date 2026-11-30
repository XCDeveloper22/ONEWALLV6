import { useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { BookOpen, Copy, Download, FileText, Loader2, CheckCircle2 } from 'lucide-react';
import { formatFormalAcademicText } from '../lib/formalFormat';
import { askOneWallAiAssistantStream } from '../services/aiAssistantService';
import { useToast } from './ToastProvider';

interface AiLectureNotesViewProps {
  user: User;
}

export function AiLectureNotesView({ user }: AiLectureNotesViewProps) {
  const [topic, setTopic] = useState('');
  const [sourceText, setSourceText] = useState('');
  const [depthLevel, setDepthLevel] = useState<'standard' | 'comprehensive' | 'expert'>('comprehensive');
  const [isGenerating, setIsGenerating] = useState(false);
  const [notesOutput, setNotesOutput] = useState<string | null>(null);
  const { showToast } = useToast();

  async function handleGenerateNotes(e: React.FormEvent) {
    e.preventDefault();
    if (!topic.trim()) {
      showToast({ type: 'error', title: 'Topic required', message: 'Please enter a lecture topic or subject.' });
      return;
    }

    setIsGenerating(true);
    try {
      const prompt = `Write formal, scholarly academic Lecture Notes for the topic: "${topic}".
Depth level: ${depthLevel}.
${sourceText.trim() ? `Reference material provided by the student:\n"""\n${sourceText.trim()}\n"""\n` : ''}
STRICT FORMATTING AND TONE RULES:
1. Maintain a strictly formal, objective, university-level academic tone throughout. Avoid casual phrases, contractions, slang, or emojis.
2. Output plain formal text only. Do NOT use Markdown symbols anywhere in your response: no ** or * asterisks, no # heading hashes, and no - dashes or bullet points.
3. Use numbered section headers in uppercase and numbered or lettered points (for example: 1., 2., a., b.) with colons instead of dashes.

Organize the lecture notes into these exact sections:
SECTION 1: LECTURE OVERVIEW AND OBJECTIVES
SECTION 2: KEY CONCEPTS AND FUNDAMENTAL PRINCIPLES
SECTION 3: TECHNICAL ANALYSIS AND DETAILED EXPLANATIONS
SECTION 4: FORMAL DEFINITIONS AND TERMINOLOGY
SECTION 5: APPLIED EXAMPLES AND CASE STUDIES
SECTION 6: FORMAL REVIEW QUESTIONS`;

      setNotesOutput(null);
      const response = await askOneWallAiAssistantStream({
        message: prompt,
        includeProfileContext: false,
        onDelta: (accumulated) => {
          const formatted = formatFormalAcademicText(accumulated);
          if (formatted) {
            setNotesOutput(formatted);
          }
        },
      });

      setNotesOutput(formatFormalAcademicText(response.reply));
      showToast({
        type: 'success',
        title: 'Lecture Notes Generated',
        message: 'Your formal AI lecture notes are ready.',
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Generation Failed',
        message: err instanceof Error ? err.message : 'Could not generate lecture notes.',
      });
    } finally {
      setIsGenerating(false);
    }
  }

  function handleCopy() {
    if (!notesOutput) return;
    navigator.clipboard.writeText(notesOutput);
    showToast({ type: 'success', title: 'Copied to clipboard' });
  }

  function handleDownload() {
    if (!notesOutput) return;
    const blob = new Blob([notesOutput], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${topic.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-lecture-notes.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToast({ type: 'success', title: 'Downloaded lecture notes' });
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center text-emerald-700 dark:text-emerald-300 shrink-0">
            <BookOpen className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-[#1C1014] dark:text-zinc-100 font-serif break-words">
              AI Lecture Notes Generator
            </h1>
            <p className="text-xs sm:text-sm text-[#5C434B] dark:text-zinc-400">
              Transform any subject, syllabus, or raw notes into formal, professionally structured academic lecture notes.
            </p>
          </div>
        </div>

        <form onSubmit={handleGenerateNotes} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#1C1014] dark:text-zinc-300 uppercase tracking-wider">
                Lecture Topic / Subject <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. Quantum Computing Entanglement & Qubits"
                className="w-full min-h-[44px] px-4 rounded-xl border border-[#E7D5DA] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm text-[#1C1014] dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                maxLength={120}
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#1C1014] dark:text-zinc-300 uppercase tracking-wider">
                Detail Depth
              </label>
              <select
                value={depthLevel}
                onChange={(e) => setDepthLevel(e.target.value as 'standard' | 'comprehensive' | 'expert')}
                className="w-full min-h-[44px] px-4 rounded-xl border border-[#E7D5DA] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm text-[#1C1014] dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-600 cursor-pointer"
              >
                <option value="standard">Standard Outline & Summary</option>
                <option value="comprehensive">Comprehensive Lecture Notes</option>
                <option value="expert">Advanced Expert & Technical Analysis</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-[#1C1014] dark:text-zinc-300 uppercase tracking-wider">
              Optional Raw Source Notes / Syllabus Excerpt
            </label>
            <textarea
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value)}
              placeholder="Paste any rough notes, syllabus points, or textbook excerpts you want AI to incorporate..."
              rows={4}
              className="w-full p-4 rounded-xl border border-[#E7D5DA] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm text-[#1C1014] dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>

          <button
            type="submit"
            disabled={isGenerating || !topic.trim()}
            className="w-full min-h-[48px] px-6 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer shadow-md transition-colors"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                <span>Generating Formal Lecture Notes...</span>
              </>
            ) : (
              <>
                <FileText className="w-5 h-5" aria-hidden="true" />
                <span>Generate AI Lecture Notes</span>
              </>
            )}
          </button>
        </form>
      </div>

      {notesOutput && (
        <div className="bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7D5DA] dark:border-zinc-800 pb-4">
            <div className="flex items-start gap-2 min-w-0 flex-1">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
              <h2 className="text-lg font-bold text-[#1C1014] dark:text-zinc-100 font-serif break-words leading-snug">
                Generated Lecture Notes: {topic}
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
                className="px-4 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer text-emerald-700 dark:text-emerald-300"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Download .txt</span>
              </button>
            </div>
          </div>

          <div className="max-w-none text-sm text-[#1C1014] dark:text-zinc-200 whitespace-pre-wrap break-words leading-relaxed">
            {notesOutput}
          </div>
        </div>
      )}
    </div>
  );
}
