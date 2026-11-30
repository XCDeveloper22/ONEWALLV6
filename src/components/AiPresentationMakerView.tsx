import { useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { Presentation, Copy, Download, Loader2, CheckCircle2, Layers } from 'lucide-react';
import { formatFormalAcademicText } from '../lib/formalFormat';
import { askOneWallAiAssistantStream } from '../services/aiAssistantService';
import { useToast } from './ToastProvider';

interface AiPresentationMakerViewProps {
  user: User;
}

export function AiPresentationMakerView({ user }: AiPresentationMakerViewProps) {
  const [topic, setTopic] = useState('');
  const [slideCount, setSlideCount] = useState<number>(8);
  const [targetAudience, setTargetAudience] = useState('College Students / Professional Seminar');
  const [isGenerating, setIsGenerating] = useState(false);
  const [presentationOutput, setPresentationOutput] = useState<string | null>(null);
  const { showToast } = useToast();

  async function handleGeneratePresentation(e: React.FormEvent) {
    e.preventDefault();
    if (!topic.trim()) {
      showToast({ type: 'error', title: 'Topic required', message: 'Please enter a presentation topic.' });
      return;
    }

    setIsGenerating(true);
    try {
      const prompt = `Create a formal, executive and academic slide deck presentation script for the topic: "${topic}".
Number of slides: ${slideCount}.
Target Audience: ${targetAudience}.

STRICT FORMATTING AND TONE RULES:
1. Maintain a formal, articulate, professional presentation tone throughout. Avoid slang, contractions, or emojis.
2. Output plain formal text only. Do NOT use Markdown symbols anywhere in your response: no ** or * asterisks, no # heading hashes, and no - dashes or bullet points.
3. Format every slide cleanly using the exact structure below with numbered points (1., 2., 3.):

SLIDE [Number]: [Formal Slide Title]
Visual and Layout Recommendation: [Formal description of chart, diagram, or visual layout]
Key Points:
1. [Formal point 1]
2. [Formal point 2]
3. [Formal point 3]
Speaker Script: [Formal, complete speaker remarks explaining the slide]

Ensure logical progression from introduction, core analysis, empirical examples, to conclusion and formal discussion.`;

      setPresentationOutput(null);
      const response = await askOneWallAiAssistantStream({
        message: prompt,
        includeProfileContext: false,
        onDelta: (accumulated) => {
          const formatted = formatFormalAcademicText(accumulated);
          if (formatted) {
            setPresentationOutput(formatted);
          }
        },
      });

      setPresentationOutput(formatFormalAcademicText(response.reply));
      showToast({
        type: 'success',
        title: 'Presentation Outline Generated',
        message: 'Your formal AI slide deck is ready.',
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Generation Failed',
        message: err instanceof Error ? err.message : 'Could not generate presentation.',
      });
    } finally {
      setIsGenerating(false);
    }
  }

  function handleCopy() {
    if (!presentationOutput) return;
    navigator.clipboard.writeText(presentationOutput);
    showToast({ type: 'success', title: 'Copied presentation outline' });
  }

  function handleDownload() {
    if (!presentationOutput) return;
    const blob = new Blob([presentationOutput], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${topic.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-presentation-deck.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToast({ type: 'success', title: 'Downloaded presentation deck' });
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 flex items-center justify-center text-sky-700 dark:text-sky-300 shrink-0">
            <Presentation className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-[#1C1014] dark:text-zinc-100 font-serif break-words">
              AI Presentation Maker
            </h1>
            <p className="text-xs sm:text-sm text-[#5C434B] dark:text-zinc-400">
              Generate formal slide decks with visual layout guidance, numbered points, and complete speaker scripts.
            </p>
          </div>
        </div>

        <form onSubmit={handleGeneratePresentation} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2 space-y-1.5">
              <label className="block text-xs font-bold text-[#1C1014] dark:text-zinc-300 uppercase tracking-wider">
                Presentation Topic / Title <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. Artificial Intelligence Ethics in Modern Healthcare"
                className="w-full min-h-[44px] px-4 rounded-xl border border-[#E7D5DA] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm text-[#1C1014] dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-sky-600"
                maxLength={120}
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-[#1C1014] dark:text-zinc-300 uppercase tracking-wider">
                Slide Count
              </label>
              <select
                value={slideCount}
                onChange={(e) => setSlideCount(Number(e.target.value))}
                className="w-full min-h-[44px] px-4 rounded-xl border border-[#E7D5DA] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm text-[#1C1014] dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-sky-600 cursor-pointer"
              >
                <option value={5}>5 Slides (Quick Overview)</option>
                <option value={8}>8 Slides (Standard Presentation)</option>
                <option value={12}>12 Slides (Detailed Keynote)</option>
                <option value={15}>15 Slides (Comprehensive Deck)</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-[#1C1014] dark:text-zinc-300 uppercase tracking-wider">
              Target Audience
            </label>
            <input
              type="text"
              value={targetAudience}
              onChange={(e) => setTargetAudience(e.target.value)}
              placeholder="e.g. University Professors, Tech Startup Investors, High School Students"
              className="w-full min-h-[44px] px-4 rounded-xl border border-[#E7D5DA] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm text-[#1C1014] dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-sky-600"
              maxLength={100}
            />
          </div>

          <button
            type="submit"
            disabled={isGenerating || !topic.trim()}
            className="w-full min-h-[48px] px-6 rounded-2xl bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer shadow-md transition-colors"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                <span>Designing Formal Slide Deck...</span>
              </>
            ) : (
              <>
                <Layers className="w-5 h-5" aria-hidden="true" />
                <span>Generate AI Presentation Deck</span>
              </>
            )}
          </button>
        </form>
      </div>

      {presentationOutput && (
        <div className="bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7D5DA] dark:border-zinc-800 pb-4">
            <div className="flex items-start gap-2 min-w-0 flex-1">
              <CheckCircle2 className="w-5 h-5 text-sky-600 shrink-0 mt-0.5" aria-hidden="true" />
              <h2 className="text-lg font-bold text-[#1C1014] dark:text-zinc-100 font-serif break-words leading-snug">
                Generated Presentation Deck: {topic}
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
                className="px-4 py-2 rounded-xl bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer text-sky-700 dark:text-sky-300"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Download .txt</span>
              </button>
            </div>
          </div>

          <div className="max-w-none text-sm text-[#1C1014] dark:text-zinc-200 whitespace-pre-wrap break-words leading-relaxed">
            {presentationOutput}
          </div>
        </div>
      )}
    </div>
  );
}
