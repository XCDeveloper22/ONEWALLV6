import {
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  RotateCcw,
  Shuffle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { FlashcardItem, FlashcardsOutput } from '../../types/reviewer';

interface FlashcardsDeckProps {
  material: FlashcardsOutput;
}

type CardFilter = 'all' | 'review' | 'unlearned';

export function FlashcardsDeck({ material }: FlashcardsDeckProps) {
  const [cards, setCards] = useState<FlashcardItem[]>(() => material.cards ?? []);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [learnedIds, setLearnedIds] = useState<Set<string>>(() => new Set());
  const [reviewIds, setReviewIds] = useState<Set<string>>(() => new Set());
  const [filterMode, setFilterMode] = useState<CardFilter>('all');

  const filteredCards = useMemo(() => {
    if (filterMode === 'review') {
      return cards.filter((c) => reviewIds.has(c.id));
    }
    if (filterMode === 'unlearned') {
      return cards.filter((c) => !learnedIds.has(c.id));
    }
    return cards;
  }, [cards, filterMode, learnedIds, reviewIds]);

  const safeIndex =
    filteredCards.length === 0 ? 0 : Math.min(currentIndex, filteredCards.length - 1);
  const currentCard = filteredCards[safeIndex] ?? null;

  const totalCount = cards.length;
  const learnedCount = cards.filter((c) => learnedIds.has(c.id)).length;
  const reviewCount = cards.filter((c) => reviewIds.has(c.id)).length;
  const progressPercent = totalCount > 0 ? Math.round((learnedCount / totalCount) * 100) : 0;

  function handleShuffle() {
    const copy = [...cards];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    setCards(copy);
    setCurrentIndex(0);
    setIsFlipped(false);
    setShowHint(false);
  }

  function handleRestart() {
    setCards(material.cards ?? []);
    setLearnedIds(new Set());
    setReviewIds(new Set());
    setFilterMode('all');
    setCurrentIndex(0);
    setIsFlipped(false);
    setShowHint(false);
  }

  function toggleLearned(cardId: string) {
    setLearnedIds((prev) => {
      const next = new Set(prev);
      if (next.has(cardId)) {
        next.delete(cardId);
      } else {
        next.add(cardId);
      }
      return next;
    });
    // Also clear review flag when marked learned
    setReviewIds((prev) => {
      if (!prev.has(cardId)) return prev;
      const next = new Set(prev);
      next.delete(cardId);
      return next;
    });
  }

  function toggleReview(cardId: string) {
    setReviewIds((prev) => {
      const next = new Set(prev);
      if (next.has(cardId)) {
        next.delete(cardId);
      } else {
        next.add(cardId);
      }
      return next;
    });
  }

  function goToCard(nextIdx: number) {
    if (filteredCards.length === 0) return;
    const clamped = (nextIdx + filteredCards.length) % filteredCards.length;
    setCurrentIndex(clamped);
    setIsFlipped(false);
    setShowHint(false);
  }

  const unclearNotes = material.unclearOrMissingNotes ?? [];

  return (
    <div className="space-y-5">
      {/* Header & Progress Bar */}
      <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#1C1014] dark:text-zinc-100">
              {material.title}
            </h2>
            {material.sourceCoverageNote && (
              <p className="text-xs text-[#6F545D] dark:text-zinc-400 mt-0.5">
                {material.sourceCoverageNote}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleShuffle}
              className="min-h-[38px] px-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-semibold text-[#1C1014] dark:text-zinc-100 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Shuffle</span>
            </button>
            <button
              type="button"
              onClick={handleRestart}
              className="min-h-[38px] px-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-semibold text-[#1C1014] dark:text-zinc-100 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Restart</span>
            </button>
          </div>
        </div>

        {/* Mastery Meter */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-[#5C434B] dark:text-zinc-400">
            <span className="tabular-nums">
              Mastered {learnedCount} of {totalCount} cards ({progressPercent}%)
            </span>
            <span className="tabular-nums">{reviewCount} marked for review</span>
          </div>
          <div className="h-2 rounded-full bg-[#EFE2E6] dark:bg-zinc-800 overflow-hidden">
            <div
              className="h-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        {/* Deck Filters */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {(
            [
              { id: 'all', label: `All (${totalCount})` },
              { id: 'unlearned', label: `Unlearned (${totalCount - learnedCount})` },
              { id: 'review', label: `For Review (${reviewCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setFilterMode(tab.id);
                setCurrentIndex(0);
                setIsFlipped(false);
                setShowHint(false);
              }}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                filterMode === tab.id
                  ? 'bg-emerald-600 text-white'
                  : 'bg-[#FCF9FA] dark:bg-zinc-800 text-[#5C434B] dark:text-zinc-300 border border-[#E7D5DA] dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {unclearNotes.length > 0 && (
        <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/70 text-xs text-amber-900 dark:text-amber-100 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <div>{unclearNotes.join(' ')}</div>
        </div>
      )}

      {/* Active Flashcard Stage */}
      {currentCard ? (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setIsFlipped((prev) => !prev)}
            aria-label={isFlipped ? 'Show question front side' : 'Flip flashcard to see answer'}
            className="w-full min-h-[260px] sm:min-h-[300px] p-6 sm:p-8 rounded-3xl bg-white dark:bg-zinc-900 border-2 border-[#E7D5DA] dark:border-zinc-800 hover:border-emerald-500/50 dark:hover:border-emerald-500/40 shadow-sm flex flex-col justify-between text-left cursor-pointer transition-all"
          >
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#6F545D] dark:text-zinc-400 w-full">
              <span className="truncate">
                Card {safeIndex + 1} of {filteredCards.length}
                {currentCard.topic ? ` · ${currentCard.topic}` : ''}
              </span>
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] font-bold uppercase tracking-wider ${
                  isFlipped
                    ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                    : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                }`}
              >
                {isFlipped ? 'Answer / Back' : 'Prompt / Front'}
              </span>
            </div>

            <div className="my-auto py-6 text-center max-w-2xl mx-auto space-y-3">
              <p className="text-lg sm:text-2xl font-semibold text-[#1C1014] dark:text-zinc-100 leading-relaxed whitespace-pre-line">
                {isFlipped ? currentCard.back : currentCard.front}
              </p>
              {!isFlipped && showHint && currentCard.hint && (
                <p className="text-xs sm:text-sm text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 px-3 py-2 rounded-xl inline-block">
                  Hint: {currentCard.hint}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 text-xs text-[#6F545D] dark:text-zinc-400 w-full">
              <span className="truncate">
                {currentCard.sourceReference || `Difficulty: ${currentCard.difficulty}`}
              </span>
              <span className="font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                Click card to flip
              </span>
            </div>
          </button>

          {/* Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => goToCard(safeIndex - 1)}
                className="min-h-[44px] px-4 rounded-xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-sm font-semibold text-[#1C1014] dark:text-zinc-100 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                <span>Previous</span>
              </button>
              <button
                type="button"
                onClick={() => goToCard(safeIndex + 1)}
                className="min-h-[44px] px-4 rounded-xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-sm font-semibold text-[#1C1014] dark:text-zinc-100 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <span>Next</span>
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!isFlipped && currentCard.hint && (
                <button
                  type="button"
                  onClick={() => setShowHint((prev) => !prev)}
                  className="min-h-[44px] px-3.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-xs font-semibold text-[#1C1014] dark:text-zinc-100 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Eye className="w-4 h-4" aria-hidden="true" />
                  <span>{showHint ? 'Hide Hint' : 'Show Hint'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => toggleReview(currentCard.id)}
                className={`min-h-[44px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors border ${
                  reviewIds.has(currentCard.id)
                    ? 'bg-amber-100 dark:bg-amber-950/60 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200'
                    : 'bg-white dark:bg-zinc-900 border-[#E7D5DA] dark:border-zinc-800 text-[#5C434B] dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                <Bookmark className="w-4 h-4" aria-hidden="true" />
                <span>{reviewIds.has(currentCard.id) ? 'Flagged for Review' : 'Mark for Review'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  toggleLearned(currentCard.id);
                  if (safeIndex + 1 < filteredCards.length) {
                    goToCard(safeIndex + 1);
                  }
                }}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  learnedIds.has(currentCard.id)
                    ? 'bg-emerald-600 text-white'
                    : 'bg-emerald-50 dark:bg-emerald-500/15 hover:bg-emerald-600 hover:text-white text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-700/60'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>{learnedIds.has(currentCard.id) ? 'Learned' : 'Mark as Learned'}</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="p-8 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 text-center space-y-3">
          <p className="text-sm font-semibold text-[#1C1014] dark:text-zinc-100">
            No flashcards match the current filter.
          </p>
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
          >
            Show All Cards
          </button>
        </div>
      )}
    </div>
  );
}
