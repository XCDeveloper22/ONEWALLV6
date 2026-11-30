import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  RotateCcw,
  Trophy,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { gameAudio } from '../../lib/gameAudio';

type Direction = 'up' | 'down' | 'left' | 'right';
type Board = number[][];

interface Game2048Props {
  userId: string;
  initialBestScore?: number;
  onScoreSubmitted?: (game: 'puzzle_2048', score: number, meta: string) => void;
}

const SIZE = 4;

const TILE_STYLES: Record<number, string> = {
  0: 'bg-[#CDC1B4]/55 dark:bg-zinc-800/80 text-transparent',
  2: 'bg-[#EEE4DA] text-[#776E65]',
  4: 'bg-[#EDE0C8] text-[#776E65]',
  8: 'bg-[#F2B179] text-white',
  16: 'bg-[#F59563] text-white',
  32: 'bg-[#F67C5F] text-white',
  64: 'bg-[#F65E3B] text-white',
  128: 'bg-[#EDCF72] text-white shadow-sm',
  256: 'bg-[#EDCC61] text-white shadow-sm',
  512: 'bg-[#EDC850] text-white shadow-sm',
  1024: 'bg-[#EDC53F] text-white shadow-md',
  2048: 'bg-[#1877F2] text-white shadow-md',
};

function createEmptyBoard(): Board {
  return Array.from({ length: SIZE }, () => Array<number>(SIZE).fill(0));
}

function cloneBoard(board: Board): Board {
  return board.map((row) => row.slice());
}

function addRandomTile(board: Board): Board {
  const empty: Array<[number, number]> = [];
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      if (board[r][c] === 0) empty.push([r, c]);
    }
  }
  if (empty.length === 0) return board;
  const [r, c] = empty[Math.floor(Math.random() * empty.length)];
  const next = cloneBoard(board);
  next[r][c] = Math.random() < 0.9 ? 2 : 4;
  return next;
}

function createInitialBoard(): Board {
  return addRandomTile(addRandomTile(createEmptyBoard()));
}

function slideLineLeft(line: number[]): { next: number[]; gained: number; moved: boolean } {
  const nonZero = line.filter((v) => v !== 0);
  const merged: number[] = [];
  let gained = 0;
  for (let i = 0; i < nonZero.length; i += 1) {
    if (i + 1 < nonZero.length && nonZero[i] === nonZero[i + 1]) {
      const val = nonZero[i] * 2;
      merged.push(val);
      gained += val;
      i += 1;
    } else {
      merged.push(nonZero[i]);
    }
  }
  while (merged.length < SIZE) merged.push(0);
  const moved = merged.some((v, idx) => v !== line[idx]);
  return { next: merged, gained, moved };
}

function moveBoard(
  board: Board,
  dir: Direction,
): { board: Board; gained: number; moved: boolean } {
  const next = createEmptyBoard();
  let gained = 0;
  let moved = false;

  for (let i = 0; i < SIZE; i += 1) {
    const line: number[] = [];
    for (let j = 0; j < SIZE; j += 1) {
      if (dir === 'left') line.push(board[i][j]);
      else if (dir === 'right') line.push(board[i][SIZE - 1 - j]);
      else if (dir === 'up') line.push(board[j][i]);
      else line.push(board[SIZE - 1 - j][i]);
    }

    const res = slideLineLeft(line);
    gained += res.gained;
    if (res.moved) moved = true;

    for (let j = 0; j < SIZE; j += 1) {
      if (dir === 'left') next[i][j] = res.next[j];
      else if (dir === 'right') next[i][SIZE - 1 - j] = res.next[j];
      else if (dir === 'up') next[j][i] = res.next[j];
      else next[SIZE - 1 - j][i] = res.next[j];
    }
  }

  return { board: next, gained, moved };
}

function canAnyMove(board: Board): boolean {
  for (let r = 0; r < SIZE; r += 1) {
    for (let c = 0; c < SIZE; c += 1) {
      const val = board[r][c];
      if (val === 0) return true;
      if (r + 1 < SIZE && board[r + 1][c] === val) return true;
      if (c + 1 < SIZE && board[r][c + 1] === val) return true;
    }
  }
  return false;
}

function getMaxTile(board: Board): number {
  let max = 0;
  for (const row of board) {
    for (const v of row) {
      if (v > max) max = v;
    }
  }
  return max;
}

export function Game2048({
  userId,
  initialBestScore = 0,
  onScoreSubmitted,
}: Game2048Props) {
  const [board, setBoard] = useState<Board>(() => createInitialBoard());
  const [previousState, setPreviousState] = useState<{ board: Board; score: number } | null>(null);
  const [score, setScore] = useState(0);
  const [bestScore, setBestScore] = useState(() => {
    if (typeof window === 'undefined') return initialBestScore;
    try {
      const saved = Number(window.localStorage.getItem(`onewall_2048_best_${userId}`) || 0);
      return Math.max(initialBestScore, saved);
    } catch {
      return initialBestScore;
    }
  });
  const [hasWon, setHasWon] = useState(false);
  const [dismissedWin, setDismissedWin] = useState(false);
  const [isGameOver, setIsGameOver] = useState(false);
  const [muted, setMuted] = useState(() => gameAudio.isMuted());

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const submittedForRunRef = useRef(false);

  const persistBestAndSubmit = useCallback(
    (finalScore: number, maxTile: number, forceSubmit = false) => {
      if (finalScore > bestScore) {
        setBestScore(finalScore);
        if (typeof window !== 'undefined') {
          try {
            window.localStorage.setItem(`onewall_2048_best_${userId}`, String(finalScore));
          } catch {
            // Ignore storage failure
          }
        }
      }
      if ((forceSubmit || !submittedForRunRef.current) && finalScore > 0) {
        submittedForRunRef.current = true;
        onScoreSubmitted?.('puzzle_2048', finalScore, `Top tile ${maxTile}`);
      }
    },
    [bestScore, onScoreSubmitted, userId],
  );

  const handleMove = useCallback(
    (dir: Direction) => {
      if (isGameOver) return;
      const res = moveBoard(board, dir);
      if (!res.moved) return;

      setPreviousState({ board: cloneBoard(board), score });
      const nextBoard = addRandomTile(res.board);
      const nextScore = score + res.gained;
      const maxTile = getMaxTile(nextBoard);

      if (res.gained > 0) {
        gameAudio.playRunnerCoin();
      } else {
        gameAudio.playTetrisMove();
      }

      setBoard(nextBoard);
      setScore(nextScore);

      if (nextScore > bestScore) {
        setBestScore(nextScore);
        if (typeof window !== 'undefined') {
          try {
            window.localStorage.setItem(`onewall_2048_best_${userId}`, String(nextScore));
          } catch {
            // Ignore
          }
        }
      }

      if (maxTile >= 2048 && !hasWon) {
        setHasWon(true);
        gameAudio.playRunnerMilestone();
        persistBestAndSubmit(nextScore, maxTile, true);
      }

      if (!canAnyMove(nextBoard)) {
        setIsGameOver(true);
        gameAudio.playTetrisGameOver();
        persistBestAndSubmit(nextScore, maxTile, true);
      }
    },
    [bestScore, board, hasWon, isGameOver, persistBestAndSubmit, score, userId],
  );

  const handleRestart = useCallback(() => {
    if (score > 0 && !submittedForRunRef.current) {
      persistBestAndSubmit(score, getMaxTile(board), true);
    }
    submittedForRunRef.current = false;
    setBoard(createInitialBoard());
    setPreviousState(null);
    setScore(0);
    setHasWon(false);
    setDismissedWin(false);
    setIsGameOver(false);
  }, [board, persistBestAndSubmit, score]);

  const handleUndo = () => {
    if (!previousState || isGameOver) return;
    setBoard(previousState.board);
    setScore(previousState.score);
    setPreviousState(null);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        handleMove('up');
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        handleMove('down');
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        handleMove('left');
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        handleMove('right');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleMove]);

  return (
    <div className="rounded-2xl bg-white dark:bg-[#242526] border border-[#DADDE1] dark:border-[#3A3B3C] p-4 sm:p-6 shadow-xs">
      <div className="max-w-lg mx-auto space-y-4">
        {/* HUD Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[#1C1E21] dark:text-[#E4E6EB]">2048 Classic</h2>
            <p className="text-xs text-[#65676B] dark:text-[#B0B3B8]">
              Combine matching numbers with Arrow keys, WASD, or swipe
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="px-3 py-1.5 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] text-center min-w-[76px]">
              <div className="text-[10px] font-semibold text-[#65676B] dark:text-[#B0B3B8]">
                Score
              </div>
              <div className="font-mono text-sm font-bold tabular-nums text-[#1C1E21] dark:text-[#E4E6EB]">
                {score.toLocaleString()}
              </div>
            </div>
            <div className="px-3 py-1.5 rounded-lg bg-[#E7F3FF] dark:bg-[#263951] text-center min-w-[76px]">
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

        {/* Action Toolbar */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleUndo}
              disabled={!previousState || isGameOver}
              className="min-h-[40px] px-3.5 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] hover:bg-[#E4E6EB] dark:hover:bg-[#4E4F50] disabled:opacity-45 text-xs font-semibold text-[#1C1E21] dark:text-[#E4E6EB] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
              Undo
            </button>
            <button
              type="button"
              onClick={handleRestart}
              className="min-h-[40px] px-4 rounded-lg bg-[#1877F2] hover:bg-[#166FE5] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              New Game
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              const next = !muted;
              setMuted(next);
              gameAudio.setMuted(next);
            }}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            className="min-h-[40px] px-3 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] hover:bg-[#E4E6EB] dark:hover:bg-[#4E4F50] text-xs font-semibold text-[#1C1E21] dark:text-[#E4E6EB] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            <span>{muted ? 'Muted' : 'Sound'}</span>
          </button>
        </div>

        {/* 4x4 Grid */}
        <div
          className="relative rounded-2xl bg-[#BBADA0] dark:bg-zinc-900 p-3 select-none touch-none"
          onTouchStart={(e) => {
            const touch = e.touches[0];
            if (touch) touchStartRef.current = { x: touch.clientX, y: touch.clientY };
          }}
          onTouchEnd={(e) => {
            if (!touchStartRef.current) return;
            const touch = e.changedTouches[0];
            if (!touch) return;
            const dx = touch.clientX - touchStartRef.current.x;
            const dy = touch.clientY - touchStartRef.current.y;
            touchStartRef.current = null;
            if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
            if (Math.abs(dx) > Math.abs(dy)) {
              handleMove(dx > 0 ? 'right' : 'left');
            } else {
              handleMove(dy > 0 ? 'down' : 'up');
            }
          }}
        >
          <div className="grid grid-cols-4 gap-2.5 aspect-square">
            {board.flatMap((row, r) =>
              row.map((value, c) => {
                const style =
                  TILE_STYLES[value] || 'bg-[#3C3A32] text-white shadow-md';
                const textSize =
                  value >= 1024
                    ? 'text-xl sm:text-2xl'
                    : value >= 128
                      ? 'text-2xl sm:text-3xl'
                      : 'text-3xl sm:text-4xl';
                return (
                  <div
                    key={`${r}-${c}`}
                    className={`rounded-xl flex items-center justify-center font-extrabold font-mono tabular-nums transition-transform duration-150 ${style} ${textSize}`}
                  >
                    {value > 0 ? value : ''}
                  </div>
                );
              }),
            )}
          </div>

          {hasWon && !dismissedWin && !isGameOver && (
            <div className="absolute inset-0 rounded-2xl bg-[#1877F2]/85 backdrop-blur-xs flex flex-col items-center justify-center text-center p-6 text-white">
              <h3 className="text-2xl font-extrabold">You reached 2048!</h3>
              <p className="text-sm text-white/90 mt-1">
                Score: <span className="font-mono font-bold tabular-nums">{score.toLocaleString()}</span>
              </p>
              <div className="mt-4 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setDismissedWin(true)}
                  className="min-h-[40px] px-4 rounded-lg bg-white text-[#1877F2] text-xs font-bold cursor-pointer"
                >
                  Keep Playing
                </button>
                <button
                  type="button"
                  onClick={handleRestart}
                  className="min-h-[40px] px-4 rounded-lg bg-black/25 hover:bg-black/35 text-white text-xs font-bold cursor-pointer"
                >
                  New Game
                </button>
              </div>
            </div>
          )}

          {isGameOver && (
            <div className="absolute inset-0 rounded-2xl bg-zinc-950/80 backdrop-blur-xs flex flex-col items-center justify-center text-center p-6 text-white">
              <h3 className="text-2xl font-extrabold">No Moves Left</h3>
              <p className="text-sm text-zinc-200 mt-1">
                Final Score:{' '}
                <span className="font-mono font-bold tabular-nums">{score.toLocaleString()}</span>
              </p>
              <button
                type="button"
                onClick={handleRestart}
                className="mt-4 min-h-[42px] px-5 rounded-lg bg-[#1877F2] hover:bg-[#166FE5] text-white text-sm font-bold cursor-pointer"
              >
                Play Again
              </button>
            </div>
          )}
        </div>

        {/* Touch / Click Directional Controls */}
        <div className="flex flex-col items-center gap-1.5 pt-1">
          <button
            type="button"
            onClick={() => handleMove('up')}
            aria-label="Slide tiles up"
            className="w-12 h-10 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] hover:bg-[#E4E6EB] dark:hover:bg-[#4E4F50] flex items-center justify-center cursor-pointer"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleMove('left')}
              aria-label="Slide tiles left"
              className="w-12 h-10 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] hover:bg-[#E4E6EB] dark:hover:bg-[#4E4F50] flex items-center justify-center cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleMove('down')}
              aria-label="Slide tiles down"
              className="w-12 h-10 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] hover:bg-[#E4E6EB] dark:hover:bg-[#4E4F50] flex items-center justify-center cursor-pointer"
            >
              <ArrowDown className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleMove('right')}
              aria-label="Slide tiles right"
              className="w-12 h-10 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] hover:bg-[#E4E6EB] dark:hover:bg-[#4E4F50] flex items-center justify-center cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
