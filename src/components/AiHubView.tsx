import { useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { GraduationCap, BookOpen, Presentation, Calendar, ArrowRight, Brain } from 'lucide-react';
import { ReviewerWorkspaceView } from './ReviewerWorkspaceView';
import { AiLectureNotesView } from './AiLectureNotesView';
import { AiPresentationMakerView } from './AiPresentationMakerView';
import { AiStudyPlannerView } from './AiStudyPlannerView';

interface AiHubViewProps {
  user: User;
}

type AiToolTab = 'hub' | 'reviewer' | 'notes' | 'presentation' | 'planner';

export function AiHubView({ user }: AiHubViewProps) {
  const [activeTool, setActiveTool] = useState<AiToolTab>('hub');

  if (activeTool === 'reviewer') {
    return (
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[#FCF9FA] dark:bg-zinc-950 text-[#1C1014] dark:text-zinc-100">
        <div className="shrink-0 w-full max-w-5xl mx-auto px-3.5 sm:px-6 pt-3 pb-1">
          <button
            type="button"
            onClick={() => setActiveTool('hub')}
            className="px-4 py-2 min-h-[38px] rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-bold text-[#1C1014] dark:text-zinc-200 inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            <span>← Back to AI Hub</span>
          </button>
        </div>
        <ReviewerWorkspaceView user={user} />
      </div>
    );
  }

  if (activeTool === 'notes') {
    return (
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain bg-[#FCF9FA] dark:bg-zinc-950 text-[#1C1014] dark:text-zinc-100 px-3.5 sm:px-6 py-4 sm:py-6 pb-24 sm:pb-12">
        <div className="max-w-5xl mx-auto space-y-4">
          <button
            type="button"
            onClick={() => setActiveTool('hub')}
            className="px-4 py-2 min-h-[38px] rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-bold text-[#1C1014] dark:text-zinc-200 inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            <span>← Back to AI Hub</span>
          </button>
          <AiLectureNotesView user={user} />
        </div>
      </div>
    );
  }

  if (activeTool === 'presentation') {
    return (
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain bg-[#FCF9FA] dark:bg-zinc-950 text-[#1C1014] dark:text-zinc-100 px-3.5 sm:px-6 py-4 sm:py-6 pb-24 sm:pb-12">
        <div className="max-w-5xl mx-auto space-y-4">
          <button
            type="button"
            onClick={() => setActiveTool('hub')}
            className="px-4 py-2 min-h-[38px] rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-bold text-[#1C1014] dark:text-zinc-200 inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            <span>← Back to AI Hub</span>
          </button>
          <AiPresentationMakerView user={user} />
        </div>
      </div>
    );
  }

  if (activeTool === 'planner') {
    return (
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain bg-[#FCF9FA] dark:bg-zinc-950 text-[#1C1014] dark:text-zinc-100 px-3.5 sm:px-6 py-4 sm:py-6 pb-24 sm:pb-12">
        <div className="max-w-5xl mx-auto space-y-4">
          <button
            type="button"
            onClick={() => setActiveTool('hub')}
            className="px-4 py-2 min-h-[38px] rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-bold text-[#1C1014] dark:text-zinc-200 inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            <span>← Back to AI Hub</span>
          </button>
          <AiStudyPlannerView user={user} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain bg-[#FCF9FA] dark:bg-zinc-950 text-[#1C1014] dark:text-zinc-100 px-3.5 sm:px-6 py-5 sm:py-8 pb-24 sm:pb-12">
      <div className="max-w-6xl mx-auto space-y-8">
        {/* Hero Banner */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-[#881337] via-[#9F1239] to-emerald-800 p-6 sm:p-10 text-white shadow-xl">
        <div className="relative z-10 space-y-3 max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/20 backdrop-blur-md text-xs font-bold uppercase tracking-wider">
            <Brain className="w-4 h-4" aria-hidden="true" />
            <span>ONEWALL AI Suite</span>
          </div>
          <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight font-serif">
            Your Personal AI Academic & Productivity Hub
          </h1>
          <p className="text-sm sm:text-base text-white/95 leading-relaxed">
            Supercharge your learning with advanced AI tools. Generate comprehensive lecture notes, custom presentation slide decks, day-by-day exam study plans, and interactive review guides instantly.
          </p>
        </div>
        <div className="absolute right-4 bottom-4 opacity-15 hidden sm:block pointer-events-none">
          <Brain className="w-64 h-64" />
        </div>
      </div>

      {/* Grid of AI Tools */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* 1. AI Reviewer */}
        <div
          onClick={() => setActiveTool('reviewer')}
          className="group cursor-pointer rounded-3xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 p-6 sm:p-7 shadow-sm hover:shadow-xl transition-all flex flex-col justify-between space-y-4"
        >
          <div className="space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center text-emerald-700 dark:text-emerald-300 group-hover:scale-110 transition-transform">
              <GraduationCap className="w-6 h-6" aria-hidden="true" />
            </div>
            <h2 className="text-lg font-bold text-[#1C1014] dark:text-zinc-100 font-serif">
              AI Reviewer & Study Guide
            </h2>
            <p className="text-xs sm:text-sm text-[#5C434B] dark:text-zinc-400 leading-relaxed">
              Upload PDF, text, or image notes to instantly generate flashcards, practice quizzes, and interactive study reviews.
            </p>
          </div>
          <div className="pt-2 flex items-center justify-between text-xs font-bold text-emerald-700 dark:text-emerald-400">
            <span>Launch Reviewer</span>
            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
          </div>
        </div>

        {/* 2. AI Lecture Notes */}
        <div
          onClick={() => setActiveTool('notes')}
          className="group cursor-pointer rounded-3xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 p-6 sm:p-7 shadow-sm hover:shadow-xl transition-all flex flex-col justify-between space-y-4"
        >
          <div className="space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 flex items-center justify-center text-teal-700 dark:text-teal-300 group-hover:scale-110 transition-transform">
              <BookOpen className="w-6 h-6" aria-hidden="true" />
            </div>
            <h2 className="text-lg font-bold text-[#1C1014] dark:text-zinc-100 font-serif">
              AI Lecture Notes Generator
            </h2>
            <p className="text-xs sm:text-sm text-[#5C434B] dark:text-zinc-400 leading-relaxed">
              Turn any topic or syllabus outline into comprehensive, professionally formatted academic lecture notes and summaries.
            </p>
          </div>
          <div className="pt-2 flex items-center justify-between text-xs font-bold text-teal-700 dark:text-teal-400">
            <span>Create Lecture Notes</span>
            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
          </div>
        </div>

        {/* 3. AI Presentation Maker */}
        <div
          onClick={() => setActiveTool('presentation')}
          className="group cursor-pointer rounded-3xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 p-6 sm:p-7 shadow-sm hover:shadow-xl transition-all flex flex-col justify-between space-y-4"
        >
          <div className="space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 flex items-center justify-center text-sky-700 dark:text-sky-300 group-hover:scale-110 transition-transform">
              <Presentation className="w-6 h-6" aria-hidden="true" />
            </div>
            <h2 className="text-lg font-bold text-[#1C1014] dark:text-zinc-100 font-serif">
              AI Presentation Maker
            </h2>
            <p className="text-xs sm:text-sm text-[#5C434B] dark:text-zinc-400 leading-relaxed">
              Design structured slide decks complete with bullet points, visual layout recommendations, and full speaker notes.
            </p>
          </div>
          <div className="pt-2 flex items-center justify-between text-xs font-bold text-sky-700 dark:text-sky-400">
            <span>Build Presentation Deck</span>
            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
          </div>
        </div>

        {/* 4. AI Study Planner */}
        <div
          onClick={() => setActiveTool('planner')}
          className="group cursor-pointer rounded-3xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 p-6 sm:p-7 shadow-sm hover:shadow-xl transition-all flex flex-col justify-between space-y-4"
        >
          <div className="space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-violet-50 dark:bg-violet-950/60 border border-violet-200 dark:border-violet-800 flex items-center justify-center text-violet-700 dark:text-violet-300 group-hover:scale-110 transition-transform">
              <Calendar className="w-6 h-6" aria-hidden="true" />
            </div>
            <h2 className="text-lg font-bold text-[#1C1014] dark:text-zinc-100 font-serif">
              AI Study Planner & Schedule
            </h2>
            <p className="text-xs sm:text-sm text-[#5C434B] dark:text-zinc-400 leading-relaxed">
              Input your exam date and subjects to generate a customized day-by-day prep schedule and milestone tracker.
            </p>
          </div>
          <div className="pt-2 flex items-center justify-between text-xs font-bold text-violet-700 dark:text-violet-400">
            <span>Generate Study Plan</span>
            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
          </div>
        </div>
        </div>
      </div>
    </div>
  );
}
