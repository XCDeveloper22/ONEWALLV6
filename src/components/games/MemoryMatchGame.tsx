import {
  Anchor,
  Compass,
  Crown,
  Flame,
  Gem,
  Heart,
  Leaf,
  Moon,
  Music,
  RotateCcw,
  Star,
  Sun,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type { ComponentType } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { gameAudio } from '../../lib/gameAudio';

type GridVariant = '4x4' | '6x4';

interface MemoryCard {
  id: string;
  pairId: string;
  label: string;
  iconKey: string;
  accentClass: string;
  isFlipped: boolean;
  isMatched: boolean;
}

interface MemoryMatchGameProps {
  userId: string;
  initialBestScore?: number;
  onScoreSubmitted?: (game: 'memory_flip', score: number, meta: string) => void;
}

const SYMBOLS: Array<{
  pairId: string;
  label: string;
  iconKey: string;
  accentClass: string;
}> = [
  { pairId: 'star', label: 'Star', iconKey: 'star', accentClass: 'text-amber-500' },
  { pairId: 'gem', label: 'Gem', iconKey: 'gem', accentClass: 'text-sky-500' },
  { pairId: 'crown', label: 'Crown', iconKey: 'crown', accentClass: 'text-yellow-500' },
  { pairId: 'heart', label: 'Heart', iconKey: 'heart', accentClass: 'text-rose-500' },
  { pairId: 'flame', label: 'Flame', iconKey: 'flame', accentClass: 'text-orange-500' },
  { pairId: 'leaf', label: 'Leaf', iconKey: 'leaf', accentClass: 'text-emerald-500' },
  { pairId: 'moon', label: 'Moon', iconKey: 'moon', accentClass: 'text-indigo-500' },
  { pairId: 'sun', label: 'Sun', iconKey: 'sun', accentClass: 'text-amber-600' },
  { pairId: 'zap', label: 'Bolt', iconKey: 'zap', accentClass: 'text-violet-500' },
  { pairId: 'music', label: 'Music', iconKey: 'music', accentClass: 'text-pink-500' },
  { pairId: 'compass', label: 'Compass', iconKey: 'compass', accentClass: 'text-cyan-600' },
  { pairId: 'anchor', label: 'Anchor', iconKey: 'anchor', accentClass: 'text-blue-600' },
];

const ICON_MAP: Record<string, ComponentType<{ className?: string }>> = {
  star: Star,
  gem: Gem,
  crown: Crown,
  heart: Heart,
  flame: Flame,
  leaf: Leaf,
  moon: Moon,
  sun: Sun,
  zap: Zap,
  music: Music,
  compass: Compass,
  anchor: Anchor,
};

function buildDeck(variant: GridVariant): MemoryCard[] {
  const pairCount = variant === '6x4' ? 12 : 8;
  const chosen = SYMBOLS.slice(0, pairCount);
  const duplicated = [...chosen, ...chosen].map((item, idx) => ({
    id: `${item.pairId}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    pairId: item.pairId,
    label: item.label,
    iconKey: item.iconKey,
    accentClass: item.accentClass,
    isFlipped: false,
    isMatched: false,
  }));
  for (let i = duplicated.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [duplicated[i], duplicated[j]] = [duplicated[j], duplicated[i]];
  }
  return duplicated;
}

export function MemoryMatchGame({
  userId,
  initialBestScore = 0,
  onScoreSubmitted,
}: MemoryMatchGameProps) {
  const [variant, setVariant] = useState<GridVariant>('4x4');
  const [cards, setCards] = useState<MemoryCard[]>(() => buildDeck('4x4'));
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [moves, setMoves] = useState(0);
  const [streak, setStreak] = useState(0);
  const [score, setScore] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const [isComplete, setIsComplete] = useState(false);
  const [bestScore, setBestScore] = useState(() => {
    if (typeof window === 'undefined') return initialBestScore;
    try {
      const saved = Number(window.localStorage.getItem(`onewall_memory_best_${userId}`) || 0);
      return Math.max(initialBestScore, saved);
    } catch {
      return initialBestScore;
    }
  });
  const [muted, setMuted] = useState(() => gameAudio.isMuted());

  const lockBoardRef = useRef(false);
  const flipBackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isRunning || isComplete) return;
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isComplete, isRunning]);

  useEffect(() => {
    return () => {
      if (flipBackTimerRef.current) {
        window.clearTimeout(flipBackTimerRef.current);
      }
    };
  }, []);

  const resetGame = useCallback((nextVariant: GridVariant = variant) => {
    if (flipBackTimerRef.current) {
      window.clearTimeout(flipBackTimerRef.current);
      flipBackTimerRef.current = null;
    }
    lockBoardRef.current = false;
    setVariant(nextVariant);
    setCards(buildDeck(nextVariant));
    setSelectedIds([]);
    setMoves(0);
    setStreak(0);
    setScore(0);
    setElapsedSec(0);
    setIsRunning(false);
    setIsComplete(false);
  }, [variant]);

  const handleCardClick = (cardId: string) => {
    if (lockBoardRef.current || isComplete) return;
    const clicked = cards.find((c) => c.id === cardId);
    if (!clicked || clicked.isFlipped || clicked.isMatched) return;

    if (!isRunning) setIsRunning(true);
    gameAudio.playTetrisRotate();

    const updated = cards.map((c) => (c.id === cardId ? { ...c, isFlipped: true } : c));
    setCards(updated);

    const nextSelected = [...selectedIds, cardId];
    setSelectedIds(nextSelected);

    if (nextSelected.length < 2) return;

    lockBoardRef.current = true;
    const nextMoves = moves + 1;
    setMoves(nextMoves);

    const [firstId, secondId] = nextSelected;
    const firstCard = updated.find((c) => c.id === firstId);
    const secondCard = updated.find((c) => c.id === secondId);

    if (firstCard && secondCard && firstCard.pairId === secondCard.pairId) {
      const nextStreak = streak + 1;
      const gained = 100 + (nextStreak - 1) * 40;
      const nextScore = score + gained;
      setStreak(nextStreak);
      setScore(nextScore);
      gameAudio.playRunnerCoin();

      const matchedDeck = updated.map((c) =>
        c.id === firstId || c.id === secondId ? { ...c, isMatched: true } : c,
      );
      setCards(matchedDeck);
      setSelectedIds([]);
      lockBoardRef.current = false;

      if (matchedDeck.every((c) => c.isMatched)) {
        const timeBonus = Math.max(0, 300 - elapsedSec * 3);
        const finalScore = nextScore + timeBonus;
        setScore(finalScore);
        setIsComplete(true);
        setIsRunning(false);
        gameAudio.playRunnerMilestone();

        if (finalScore > bestScore) {
          setBestScore(finalScore);
          if (typeof window !== 'undefined') {
            try {
              window.localStorage.setItem(`onewall_memory_best_${userId}`, String(finalScore));
            } catch {
              // Ignore
            }
          }
        }
        onScoreSubmitted?.(
          'memory_flip',
          finalScore,
          `${variant} · ${nextMoves} moves`,
        );
      }
    } else {
      setStreak(0);
      flipBackTimerRef.current = window.setTimeout(() => {
        setCards((prev) =>
          prev.map((c) =>
            c.id === firstId || c.id === secondId ? { ...c, isFlipped: false } : c,
          ),
        );
        setSelectedIds([]);
        lockBoardRef.current = false;
      }, 650);
    }
  };

  const matchedPairs = cards.filter((c) => c.isMatched).length / 2;
  const totalPairs = cards.length / 2;

  return (
    <div className="rounded-2xl bg-white dark:bg-[#242526] border border-[#DADDE1] dark:border-[#3A3B3C] p-4 sm:p-6 shadow-xs">
      <div className="max-w-2xl mx-auto space-y-4">
        {/* Header HUD */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[#1C1E21] dark:text-[#E4E6EB]">Memory Flip</h2>
            <p className="text-xs text-[#65676B] dark:text-[#B0B3B8]">
              Match every pair in as few moves and seconds as possible
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="px-3 py-1.5 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] text-center min-w-[66px]">
              <div className="text-[10px] font-semibold text-[#65676B] dark:text-[#B0B3B8]">
                Pairs
              </div>
              <div className="font-mono text-sm font-bold tabular-nums text-[#1C1E21] dark:text-[#E4E6EB]">
                {matchedPairs}/{totalPairs}
              </div>
            </div>
            <div className="px-3 py-1.5 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] text-center min-w-[66px]">
              <div className="text-[10px] font-semibold text-[#65676B] dark:text-[#B0B3B8]">
                Moves
              </div>
              <div className="font-mono text-sm font-bold tabular-nums text-[#1C1E21] dark:text-[#E4E6EB]">
                {moves}
              </div>
            </div>
            <div className="px-3 py-1.5 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] text-center min-w-[66px]">
              <div className="text-[10px] font-semibold text-[#65676B] dark:text-[#B0B3B8]">
                Time
              </div>
              <div className="font-mono text-sm font-bold tabular-nums text-[#1C1E21] dark:text-[#E4E6EB]">
                {elapsedSec}s
              </div>
            </div>
            <div className="px-3 py-1.5 rounded-lg bg-[#E7F3FF] dark:bg-[#263951] text-center min-w-[74px]">
              <div className="text-[10px] font-semibold text-[#1877F2] dark:text-[#66A9FF] flex items-center justify-center gap-1">
                <Trophy className="w-3 h-3" aria-hidden="true" />
                Best
              </div>
              <div className="font-mono text-sm font-bold tabular-nums text-[#1877F2] dark:text-[#66A9FF]">
                {bestScore.toLocaleString()}
              </div>
            </div>
          </div>
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C]">
            <button
              type="button"
              onClick={() => resetGame('4x4')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                variant === '4x4'
                  ? 'bg-white dark:bg-[#242526] text-[#1877F2] dark:text-[#66A9FF] shadow-xs'
                  : 'text-[#65676B] dark:text-[#B0B3B8] hover:text-[#1C1E21] dark:hover:text-white'
              }`}
            >
              4×4 Classic
            </button>
            <button
              type="button"
              onClick={() => resetGame('6x4')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                variant === '6x4'
                  ? 'bg-white dark:bg-[#242526] text-[#1877F2] dark:text-[#66A9FF] shadow-xs'
                  : 'text-[#65676B] dark:text-[#B0B3B8] hover:text-[#1C1E21] dark:hover:text-white'
              }`}
            >
              6×4 Challenge
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => resetGame(variant)}
              className="min-h-[40px] px-4 rounded-lg bg-[#1877F2] hover:bg-[#166FE5] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Shuffle New Deck
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !muted;
                setMuted(next);
                gameAudio.setMuted(next);
              }}
              aria-label={muted ? 'Unmute sound' : 'Mute sound'}
              className="min-h-[40px] px-3 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] hover:bg-[#E4E6EB] dark:hover:bg-[#4E4F50] text-xs font-semibold text-[#1C1E21] dark:text-[#E4E6EB] inline-flex items-center gap-1.5 cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              <span>{muted ? 'Muted' : 'Sound'}</span>
            </button>
          </div>
        </div>

        {/* Card Board */}
        <div className="relative rounded-2xl bg-[#0F2747] p-3 sm:p-4">
          <div
            className={`grid gap-2.5 ${
              variant === '6x4' ? 'grid-cols-4 sm:grid-cols-6' : 'grid-cols-4'
            }`}
          >
            {cards.map((card) => {
              const Icon = ICON_MAP[card.iconKey] || Star;
              const faceUp = card.isFlipped || card.isMatched;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => handleCardClick(card.id)}
                  aria-label={faceUp ? card.label : 'Hidden memory card'}
                  className={`aspect-square rounded-xl border transition-transform duration-150 flex flex-col items-center justify-center cursor-pointer select-none ${
                    card.isMatched
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-400/70 scale-[0.98]'
                      : faceUp
                        ? 'bg-white dark:bg-zinc-900 border-white/80 shadow-sm'
                        : 'bg-[#1877F2] hover:bg-[#1E82FF] border-[#66A9FF]/40 shadow-xs active:scale-95'
                  }`}
                >
                  {faceUp ? (
                    <Icon className={`w-7 h-7 sm:w-8 sm:h-8 ${card.accentClass}`} />
                  ) : (
                    <span className="w-6 h-6 rounded-md border-2 border-white/35 rotate-45" />
                  )}
                </button>
              );
            })}
          </div>

          {isComplete && (
            <div className="mt-4 rounded-xl bg-white/95 dark:bg-zinc-900/95 p-4 flex flex-wrap items-center justify-between gap-3 shadow-md">
              <div>
                <h3 className="text-base font-bold text-[#1C1E21] dark:text-[#E4E6EB]">
                  Deck Cleared!
                </h3>
                <p className="text-xs text-[#65676B] dark:text-[#B0B3B8]">
                  Score{' '}
                  <span className="font-mono font-bold tabular-nums text-[#1877F2]">
                    {score.toLocaleString()}
                  </span>{' '}
                  · {moves} moves · {elapsedSec}s
                </p>
              </div>
              <button
                type="button"
                onClick={() => resetGame(variant)}
                className="min-h-[40px] px-4 rounded-lg bg-[#1877F2] hover:bg-[#166FE5] text-white text-xs font-bold cursor-pointer transition-colors"
              >
                Play Again
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
