import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  LayoutGrid,
  List,
  Plus,
  RotateCcw,
  Shuffle,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  FeedbackMode,
  PracticeExamOutput,
  QuizAttemptProgress,
  QuizOutput,
  StudyQuestion,
} from '../../types/reviewer';

interface QuizRunnerProps {
  material: QuizOutput | PracticeExamOutput;
  feedbackMode: FeedbackMode;
  timedMode: boolean;
  timeLimitMinutes: number;
  isGeneratingMore?: boolean;
  onGenerateMoreQuestions?: (existingPrompts: string[]) => void;
  onCompleteAttempt?: (progress: QuizAttemptProgress) => void;
}

type AnswerValue = string | string[] | Record<string, string>;

function normalizeTextAnswer(val: string): string {
  return val
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function evaluateQuestionCorrectness(q: StudyQuestion, answer: AnswerValue | undefined): boolean {
  if (!answer) return false;

  if (q.format === 'multiple-choice' || q.format === 'true-false') {
    if (typeof answer !== 'string') return false;
    return normalizeTextAnswer(answer) === normalizeTextAnswer(q.correctAnswer || '');
  }

  if (q.format === 'identification' || q.format === 'fill-in-blank') {
    if (typeof answer !== 'string' || !answer.trim()) return false;
    const given = normalizeTextAnswer(answer);
    const candidates = [q.correctAnswer || '', ...(q.acceptedAnswers ?? [])]
      .map(normalizeTextAnswer)
      .filter(Boolean);
    return candidates.some((cand) => cand === given);
  }

  if (q.format === 'multiple-select') {
    if (!Array.isArray(answer)) return false;
    const expected = new Set((q.correctAnswers ?? []).map(normalizeTextAnswer).filter(Boolean));
    const given = new Set(answer.map(normalizeTextAnswer).filter(Boolean));
    if (expected.size === 0 || expected.size !== given.size) return false;
    for (const item of expected) {
      if (!given.has(item)) return false;
    }
    return true;
  }

  if (q.format === 'matching') {
    if (!answer || typeof answer !== 'object' || Array.isArray(answer)) return false;
    const pairs = q.matchingPairs ?? [];
    if (pairs.length === 0) return false;
    return pairs.every(
      (pair) =>
        normalizeTextAnswer(answer[pair.prompt] || '') === normalizeTextAnswer(pair.match),
    );
  }

  return false;
}

function isQuestionAnswered(q: StudyQuestion, answer: AnswerValue | undefined): boolean {
  if (!answer) return false;
  if (typeof answer === 'string') return answer.trim().length > 0;
  if (Array.isArray(answer)) return answer.length > 0;
  const pairs = q.matchingPairs ?? [];
  return pairs.length > 0 && pairs.every((p) => Boolean(answer[p.prompt]?.trim()));
}

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function QuizRunner({
  material,
  feedbackMode,
  timedMode,
  timeLimitMinutes,
  isGeneratingMore = false,
  onGenerateMoreQuestions,
  onCompleteAttempt,
}: QuizRunnerProps) {
  const isExam = material.kind === 'practice-exam';
  const effectiveFeedbackMode: FeedbackMode = isExam ? 'after-submit' : feedbackMode;

  const [questions, setQuestions] = useState<StudyQuestion[]>(() => material.questions ?? []);
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() => new Set());
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [viewLayout, setViewLayout] = useState<'single' | 'all'>(
    isExam ? 'single' : 'single',
  );
  const [currentIdx, setCurrentIdx] = useState(0);
  const [mistakesOnly, setMistakesOnly] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(() =>
    (isExam || timedMode) ? Math.max(1, timeLimitMinutes) * 60 : 0,
  );

  // Sync if user generates more questions or switches material
  useEffect(() => {
    setQuestions(material.questions ?? []);
  }, [material]);

  const submitAll = useCallback(() => {
    setIsSubmitted(true);
    setViewLayout('all');
    const correctCount = questions.filter((q) =>
      evaluateQuestionCorrectness(q, answers[q.id]),
    ).length;
    const totalQuestions = questions.length;
    const scorePercent =
      totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
    onCompleteAttempt?.({
      correctCount,
      totalQuestions,
      lastScorePercent: scorePercent,
      completedAt: new Date().toISOString(),
    });
  }, [answers, onCompleteAttempt, questions]);

  // Countdown timer for timed quiz / practice exam
  const timerEnabled = (isExam || timedMode) && !isSubmitted && questions.length > 0;
  useEffect(() => {
    if (!timerEnabled) return;
    if (secondsLeft <= 0) {
      submitAll();
      return;
    }
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [secondsLeft, submitAll, timerEnabled]);

  useEffect(() => {
    if (timerEnabled && secondsLeft === 0) {
      submitAll();
    }
  }, [secondsLeft, submitAll, timerEnabled]);

  // Pre-compute shuffled matching right-hand choices per question id so selections stay stable
  const matchingOptionsByQuestion = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const q of questions) {
      if (q.format === 'matching' && Array.isArray(q.matchingPairs)) {
        map[q.id] = shuffleArray(q.matchingPairs.map((p) => p.match));
      }
    }
    return map;
  }, [questions]);

  function handleRetry(withShuffle = false) {
    setAnswers({});
    setRevealedIds(new Set());
    setIsSubmitted(false);
    setMistakesOnly(false);
    setCurrentIdx(0);
    if (isExam || timedMode) {
      setSecondsLeft(Math.max(1, timeLimitMinutes) * 60);
    }
    if (withShuffle) {
      const shuffled = shuffleArray(questions).map((q) => {
        if (
          (q.format === 'multiple-choice' || q.format === 'multiple-select') &&
          Array.isArray(q.choices)
        ) {
          return { ...q, choices: shuffleArray(q.choices) };
        }
        return q;
      });
      setQuestions(shuffled);
    }
  }

  function updateAnswer(q: StudyQuestion, val: AnswerValue) {
    if (isSubmitted) return;
    if (effectiveFeedbackMode === 'immediate' && revealedIds.has(q.id)) return;
    setAnswers((prev) => ({ ...prev, [q.id]: val }));
  }

  function checkSingleQuestion(qId: string) {
    setRevealedIds((prev) => new Set(prev).add(qId));
  }

  const answeredCount = questions.filter((q) => isQuestionAnswered(q, answers[q.id])).length;
  const correctCount = questions.filter((q) =>
    evaluateQuestionCorrectness(q, answers[q.id]),
  ).length;
  const scorePercent =
    questions.length > 0 ? Math.round((correctCount / questions.length) * 100) : 0;

  const displayedQuestions = useMemo(() => {
    if (isSubmitted && mistakesOnly) {
      return questions.filter((q) => !evaluateQuestionCorrectness(q, answers[q.id]));
    }
    if (viewLayout === 'single' && !isSubmitted) {
      return questions[currentIdx] ? [questions[currentIdx]] : [];
    }
    return questions;
  }, [answers, currentIdx, isSubmitted, mistakesOnly, questions, viewLayout]);

  const unclearNotes = material.unclearOrMissingNotes ?? [];

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#1C1014] dark:text-zinc-100">
              {material.title}
            </h2>
            <p className="text-xs text-[#6F545D] dark:text-zinc-400">
              {material.instructions}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {(isExam || timedMode) && !isSubmitted && (
              <div
                className={`min-h-[38px] px-3 rounded-xl inline-flex items-center gap-1.5 text-xs font-mono font-bold tabular-nums border ${
                  secondsLeft <= 60
                    ? 'bg-red-50 dark:bg-red-950/60 border-red-300 dark:border-red-800 text-red-700 dark:text-red-300'
                    : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{formatCountdown(secondsLeft)}</span>
              </div>
            )}

            {!isSubmitted && (
              <div className="inline-flex rounded-xl bg-zinc-100 dark:bg-zinc-800 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewLayout('single')}
                  className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                    viewLayout === 'single'
                      ? 'bg-white dark:bg-zinc-900 text-[#1C1014] dark:text-zinc-100 shadow-xs'
                      : 'text-[#6F545D] dark:text-zinc-400'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>One-by-one</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewLayout('all')}
                  className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                    viewLayout === 'all'
                      ? 'bg-white dark:bg-zinc-900 text-[#1C1014] dark:text-zinc-100 shadow-xs'
                      : 'text-[#6F545D] dark:text-zinc-400'
                  }`}
                >
                  <List className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Full View</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Progress Bar */}
        {!isSubmitted && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[#5C434B] dark:text-zinc-400 tabular-nums">
              <span>
                Answered {answeredCount} of {questions.length}
              </span>
              <span>
                {questions.length > 0 ? Math.round((answeredCount / questions.length) * 100) : 0}%
              </span>
            </div>
            <div className="h-2 rounded-full bg-[#EFE2E6] dark:bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-300"
                style={{
                  width: `${questions.length > 0 ? (answeredCount / questions.length) * 100 : 0}%`,
                }}
              />
            </div>
          </div>
        )}

        {/* Navigator Grid for Practice Exam / Quiz */}
        {questions.length > 1 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {questions.map((q, idx) => {
              const answered = isQuestionAnswered(q, answers[q.id]);
              const isCurrent = viewLayout === 'single' && !isSubmitted && idx === currentIdx;
              const isCorrect =
                (isSubmitted || revealedIds.has(q.id)) &&
                evaluateQuestionCorrectness(q, answers[q.id]);
              const isWrong =
                (isSubmitted || revealedIds.has(q.id)) &&
                !evaluateQuestionCorrectness(q, answers[q.id]);

              let btnClass =
                'bg-[#FCF9FA] dark:bg-zinc-800 border-[#E7D5DA] dark:border-zinc-700 text-[#5C434B] dark:text-zinc-300';
              if (isCorrect) {
                btnClass =
                  'bg-emerald-600 border-emerald-600 text-white';
              } else if (isWrong) {
                btnClass =
                  'bg-red-600 border-red-600 text-white';
              } else if (isCurrent) {
                btnClass =
                  'bg-emerald-50 dark:bg-emerald-500/20 border-emerald-600 text-emerald-700 dark:text-emerald-300 ring-2 ring-emerald-500/30';
              } else if (answered) {
                btnClass =
                  'bg-zinc-900 dark:bg-zinc-100 border-zinc-900 dark:border-zinc-100 text-white dark:text-zinc-900';
              }

              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => {
                    if (viewLayout === 'single' && !isSubmitted) {
                      setCurrentIdx(idx);
                    } else {
                      document
                        .getElementById(`study-q-${q.id}`)
                        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }
                  }}
                  aria-label={`Jump to question ${idx + 1}`}
                  className={`w-8 h-8 rounded-lg border text-xs font-mono font-bold inline-flex items-center justify-center cursor-pointer transition-colors tabular-nums ${btnClass}`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {unclearNotes.length > 0 && (
        <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/70 text-xs text-amber-900 dark:text-amber-100 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <div>{unclearNotes.join(' ')}</div>
        </div>
      )}

      {/* Results Banner */}
      {isSubmitted && (
        <section className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border-2 border-emerald-500/40 dark:border-emerald-500/30 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                  scorePercent >= (isExam ? material.passingScorePercent : 70)
                    ? 'bg-emerald-600 text-white'
                    : 'bg-amber-500 text-white'
                }`}
              >
                <Award className="w-6 h-6" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#6F545D] dark:text-zinc-400">
                  {isExam ? 'Practice Exam Score' : 'Quiz Results'}
                </p>
                <p className="text-2xl font-bold text-[#1C1014] dark:text-zinc-100 tabular-nums">
                  {correctCount} / {questions.length} Correct ({scorePercent}%)
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {correctCount < questions.length && (
                <button
                  type="button"
                  onClick={() => setMistakesOnly((prev) => !prev)}
                  className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors border ${
                    mistakesOnly
                      ? 'bg-red-600 border-red-600 text-white'
                      : 'bg-red-50 dark:bg-red-950/50 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
                  }`}
                >
                  {mistakesOnly
                    ? `Showing Mistakes (${questions.length - correctCount})`
                    : `Review Mistakes (${questions.length - correctCount})`}
                </button>
              )}

              <button
                type="button"
                onClick={() => handleRetry(false)}
                className="min-h-[40px] px-3.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-semibold text-[#1C1014] dark:text-zinc-100 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Retry</span>
              </button>

              <button
                type="button"
                onClick={() => handleRetry(true)}
                className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Retry Shuffled</span>
              </button>

              {onGenerateMoreQuestions && (
                <button
                  type="button"
                  disabled={isGeneratingMore}
                  onClick={() => onGenerateMoreQuestions(questions.map((q) => q.question))}
                  className="min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-zinc-800 border border-[#E7D5DA] dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-700 text-xs font-semibold text-[#1C1014] dark:text-zinc-100 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isGeneratingMore ? 'Generating...' : 'More Questions'}</span>
                </button>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Question Cards */}
      <div className="space-y-4">
        {displayedQuestions.length === 0 && isSubmitted && mistakesOnly ? (
          <div className="p-8 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 text-center text-sm font-medium text-emerald-700 dark:text-emerald-300">
            Perfect score — no mistakes to review!
          </div>
        ) : (
          displayedQuestions.map((q) => {
            const globalNumber = questions.findIndex((item) => item.id === q.id) + 1;
            const userAnswer = answers[q.id];
            const showFeedback = isSubmitted || (effectiveFeedbackMode === 'immediate' && revealedIds.has(q.id));
            const isCorrect = showFeedback && evaluateQuestionCorrectness(q, userAnswer);
            const answered = isQuestionAnswered(q, userAnswer);

            return (
              <div
                id={`study-q-${q.id}`}
                key={q.id}
                className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6F545D] dark:text-zinc-400">
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    Question {globalNumber} of {questions.length} · {q.format.replace(/-/g, ' ')}
                  </span>
                  <span>
                    {q.topic ? `${q.topic} · ` : ''}
                    {q.difficulty}
                    {q.sourceReference ? ` · ${q.sourceReference}` : ''}
                  </span>
                </div>

                <h3 className="text-base sm:text-lg font-bold text-[#1C1014] dark:text-zinc-100 leading-snug">
                  {q.question}
                </h3>

                {/* Multiple Choice & True/False */}
                {(q.format === 'multiple-choice' || q.format === 'true-false') && (
                  <div className="space-y-2">
                    {(q.choices && q.choices.length > 0
                      ? q.choices
                      : q.format === 'true-false'
                        ? ['True', 'False']
                        : []
                    ).map((choice, cIdx) => {
                      const isSelected = userAnswer === choice;
                      const isActualCorrect =
                        normalizeTextAnswer(choice) ===
                        normalizeTextAnswer(q.correctAnswer || '');

                      let optionClass =
                        'bg-[#FCF9FA] dark:bg-zinc-950/60 border-[#E7D5DA] dark:border-zinc-800 hover:border-emerald-500/50 text-[#1C1014] dark:text-zinc-100';

                      if (showFeedback) {
                        if (isActualCorrect) {
                          optionClass =
                            'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 text-emerald-900 dark:text-emerald-100 font-semibold';
                        } else if (isSelected) {
                          optionClass =
                            'bg-red-50 dark:bg-red-950/50 border-red-500 text-red-900 dark:text-red-100';
                        }
                      } else if (isSelected) {
                        optionClass =
                          'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-600 text-emerald-900 dark:text-emerald-100 font-semibold';
                      }

                      return (
                        <button
                          key={`${q.id}-c-${cIdx}`}
                          type="button"
                          disabled={showFeedback}
                          onClick={() => updateAnswer(q, choice)}
                          className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl border text-left text-sm flex items-center justify-between gap-3 cursor-pointer transition-colors disabled:cursor-default ${optionClass}`}
                        >
                          <span>{choice}</span>
                          {showFeedback && isActualCorrect && (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                          )}
                          {showFeedback && isSelected && !isActualCorrect && (
                            <XCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" aria-hidden="true" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Multiple Select */}
                {q.format === 'multiple-select' && (
                  <div className="space-y-2">
                    <p className="text-xs text-[#6F545D] dark:text-zinc-400">
                      Select all answers that apply:
                    </p>
                    {(q.choices ?? []).map((choice, cIdx) => {
                      const selectedList = Array.isArray(userAnswer) ? userAnswer : [];
                      const isSelected = selectedList.includes(choice);
                      const expectedSet = new Set(
                        (q.correctAnswers ?? []).map(normalizeTextAnswer),
                      );
                      const isActualCorrect = expectedSet.has(normalizeTextAnswer(choice));

                      let boxClass =
                        'bg-[#FCF9FA] dark:bg-zinc-950/60 border-[#E7D5DA] dark:border-zinc-800 text-[#1C1014] dark:text-zinc-100';
                      if (showFeedback) {
                        if (isActualCorrect) {
                          boxClass =
                            'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 text-emerald-900 dark:text-emerald-100 font-semibold';
                        } else if (isSelected) {
                          boxClass =
                            'bg-red-50 dark:bg-red-950/50 border-red-500 text-red-900 dark:text-red-100';
                        }
                      } else if (isSelected) {
                        boxClass =
                          'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-600 text-emerald-900 dark:text-emerald-100 font-semibold';
                      }

                      return (
                        <button
                          key={`${q.id}-ms-${cIdx}`}
                          type="button"
                          disabled={showFeedback}
                          onClick={() => {
                            const next = isSelected
                              ? selectedList.filter((item) => item !== choice)
                              : [...selectedList, choice];
                            updateAnswer(q, next);
                          }}
                          className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl border text-left text-sm flex items-center gap-3 cursor-pointer transition-colors disabled:cursor-default ${boxClass}`}
                        >
                          <span
                            className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 text-[11px] font-bold ${
                              isSelected
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'border-zinc-400 dark:border-zinc-600'
                            }`}
                          >
                            {isSelected ? '✓' : ''}
                          </span>
                          <span className="flex-1">{choice}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Identification & Fill in the Blanks */}
                {(q.format === 'identification' || q.format === 'fill-in-blank') && (
                  <div className="space-y-2">
                    <input
                      type="text"
                      disabled={showFeedback}
                      value={typeof userAnswer === 'string' ? userAnswer : ''}
                      onChange={(e) => updateAnswer(q, e.target.value)}
                      placeholder={
                        q.format === 'fill-in-blank'
                          ? 'Type the missing word or phrase...'
                          : 'Type the exact term or concept...'
                      }
                      className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#FCF9FA] dark:bg-zinc-950 border border-[#DEC7CE] dark:border-zinc-700 focus:border-emerald-600 focus:outline-none text-sm text-[#1C1014] dark:text-zinc-100"
                    />
                    {showFeedback && !isCorrect && q.correctAnswer && (
                      <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        Expected answer: {q.correctAnswer}
                      </p>
                    )}
                  </div>
                )}

                {/* Matching Type */}
                {q.format === 'matching' && (
                  <div className="space-y-2.5">
                    {(q.matchingPairs ?? []).map((pair, pIdx) => {
                      const mapVal =
                        userAnswer && typeof userAnswer === 'object' && !Array.isArray(userAnswer)
                          ? userAnswer
                          : {};
                      const picked = mapVal[pair.prompt] || '';
                      const pairCorrect =
                        normalizeTextAnswer(picked) === normalizeTextAnswer(pair.match);
                      const options = matchingOptionsByQuestion[q.id] ?? [];

                      return (
                        <div
                          key={`${q.id}-pair-${pIdx}`}
                          className="p-3 rounded-xl bg-[#FCF9FA] dark:bg-zinc-950/60 border border-[#E7D5DA] dark:border-zinc-800 grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center"
                        >
                          <div className="text-sm font-medium text-[#1C1014] dark:text-zinc-100">
                            {pIdx + 1}. {pair.prompt}
                          </div>
                          <div className="space-y-1">
                            <select
                              disabled={showFeedback}
                              value={picked}
                              onChange={(e) =>
                                updateAnswer(q, { ...mapVal, [pair.prompt]: e.target.value })
                              }
                              className="w-full min-h-[40px] px-3 rounded-xl bg-white dark:bg-zinc-900 border border-[#DEC7CE] dark:border-zinc-700 text-sm text-[#1C1014] dark:text-zinc-100 focus:border-emerald-600 focus:outline-none"
                            >
                              <option value="">Select match...</option>
                              {options.map((opt, oIdx) => (
                                <option key={oIdx} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                            {showFeedback && !pairCorrect && (
                              <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                Match: {pair.match}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Immediate Check Button */}
                {effectiveFeedbackMode === 'immediate' && !isSubmitted && !revealedIds.has(q.id) && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={!answered}
                      onClick={() => checkSingleQuestion(q.id)}
                      className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-xs font-semibold cursor-pointer disabled:cursor-not-allowed transition-colors"
                    >
                      Check Answer
                    </button>
                  </div>
                )}

                {/* Answer Explanation Feedback */}
                {showFeedback && (
                  <div
                    className={`p-3.5 rounded-xl border text-xs sm:text-sm space-y-1 ${
                      isCorrect
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800/60 text-emerald-950 dark:text-emerald-100'
                        : 'bg-red-50/70 dark:bg-red-950/35 border-red-200 dark:border-red-800/60 text-red-950 dark:text-red-100'
                    }`}
                  >
                    <p className="font-bold">
                      {isCorrect ? 'Correct' : 'Incorrect'}
                    </p>
                    <p className="leading-relaxed opacity-95">{q.explanation}</p>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Bottom Navigation & Submit Controls */}
      {!isSubmitted && questions.length > 0 && (
        <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          {viewLayout === 'single' ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={currentIdx === 0}
                onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                className="min-h-[42px] px-3.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-45 text-xs font-semibold text-[#1C1014] dark:text-zinc-100 inline-flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                <span>Previous</span>
              </button>
              <button
                type="button"
                disabled={currentIdx >= questions.length - 1}
                onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
                className="min-h-[42px] px-3.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-45 text-xs font-semibold text-[#1C1014] dark:text-zinc-100 inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <span className="text-xs text-[#6F545D] dark:text-zinc-400">
              {answeredCount} of {questions.length} answered
            </span>
          )}

          <button
            type="button"
            onClick={submitAll}
            className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer transition-colors shadow-xs"
          >
            {isExam ? 'Submit Practice Exam' : 'Finish & Grade Quiz'}
          </button>
        </div>
      )}
    </div>
  );
}
