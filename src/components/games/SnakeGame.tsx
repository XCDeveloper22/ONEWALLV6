import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Pause,
  Play,
  RotateCcw,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { gameAudio } from '../../lib/gameAudio';

type GridPoint = { x: number; y: number };
type SnakeDirection = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';
type SnakeSpeed = 'chill' | 'classic' | 'turbo';
type GamePhase = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

interface SnakeGameProps {
  userId: string;
  initialBestScore?: number;
  onScoreSubmitted?: (game: 'retro_snake', score: number, meta: string) => void;
}

const GRID_SIZE = 20;
const CANVAS_PX = 420;
const CELL_PX = CANVAS_PX / GRID_SIZE;

const SPEED_MS: Record<SnakeSpeed, number> = {
  chill: 145,
  classic: 105,
  turbo: 72,
};

function randomFood(occupied: GridPoint[]): GridPoint {
  const occupiedKeys = new Set(occupied.map((p) => `${p.x}:${p.y}`));
  const candidates: GridPoint[] = [];
  for (let y = 0; y < GRID_SIZE; y += 1) {
    for (let x = 0; x < GRID_SIZE; x += 1) {
      if (!occupiedKeys.has(`${x}:${y}`)) candidates.push({ x, y });
    }
  }
  if (candidates.length === 0) return { x: 0, y: 0 };
  return candidates[Math.floor(Math.random() * candidates.length)];
}

const OPPOSITE_DIR: Record<SnakeDirection, SnakeDirection> = {
  UP: 'DOWN',
  DOWN: 'UP',
  LEFT: 'RIGHT',
  RIGHT: 'LEFT',
};

export function SnakeGame({
  userId,
  initialBestScore = 0,
  onScoreSubmitted,
}: SnakeGameProps) {
  const [phase, setPhase] = useState<GamePhase>('TITLE_MENU');
  const [speedMode, setSpeedMode] = useState<SnakeSpeed>('classic');
  const [score, setScore] = useState(0);
  const [length, setLength] = useState(3);
  const [bestScore, setBestScore] = useState(() => {
    if (typeof window === 'undefined') return initialBestScore;
    try {
      const saved = Number(window.localStorage.getItem(`onewall_snake_best_${userId}`) || 0);
      return Math.max(initialBestScore, saved);
    } catch {
      return initialBestScore;
    }
  });
  const [muted, setMuted] = useState(() => gameAudio.isMuted());

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const snakeRef = useRef<GridPoint[]>([
    { x: 10, y: 10 },
    { x: 9, y: 10 },
    { x: 8, y: 10 },
  ]);
  const dirRef = useRef<SnakeDirection>('RIGHT');
  const nextDirQueueRef = useRef<SnakeDirection[]>([]);
  const foodRef = useRef<GridPoint>({ x: 15, y: 10 });
  const bonusFoodRef = useRef<GridPoint | null>(null);
  const bonusTicksLeftRef = useRef(0);
  const scoreRef = useRef(0);
  const phaseRef = useRef<GamePhase>('TITLE_MENU');
  phaseRef.current = phase;

  const drawScene = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Board checkerboard
    for (let y = 0; y < GRID_SIZE; y += 1) {
      for (let x = 0; x < GRID_SIZE; x += 1) {
        ctx.fillStyle = (x + y) % 2 === 0 ? '#0F172A' : '#162033';
        ctx.fillRect(x * CELL_PX, y * CELL_PX, CELL_PX, CELL_PX);
      }
    }

    // Standard Apple
    const food = foodRef.current;
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.arc(
      food.x * CELL_PX + CELL_PX / 2,
      food.y * CELL_PX + CELL_PX / 2,
      CELL_PX * 0.36,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.fillStyle = '#86EFAC';
    ctx.fillRect(food.x * CELL_PX + CELL_PX * 0.48, food.y * CELL_PX + 2, 3, 4);

    // Bonus Golden Apple
    if (bonusFoodRef.current) {
      const bonus = bonusFoodRef.current;
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.arc(
        bonus.x * CELL_PX + CELL_PX / 2,
        bonus.y * CELL_PX + CELL_PX / 2,
        CELL_PX * 0.4,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }

    // Snake Body & Head
    const snake = snakeRef.current;
    for (let i = snake.length - 1; i >= 0; i -= 1) {
      const seg = snake[i];
      const isHead = i === 0;
      ctx.fillStyle = isHead ? '#10B981' : i % 2 === 0 ? '#059669' : '#047857';
      const pad = isHead ? 1.5 : 2.5;
      ctx.beginPath();
      ctx.roundRect(
        seg.x * CELL_PX + pad,
        seg.y * CELL_PX + pad,
        CELL_PX - pad * 2,
        CELL_PX - pad * 2,
        isHead ? 6 : 4,
      );
      ctx.fill();

      if (isHead) {
        ctx.fillStyle = '#FFFFFF';
        const cx = seg.x * CELL_PX + CELL_PX / 2;
        const cy = seg.y * CELL_PX + CELL_PX / 2;
        const eyeOffset = 3.5;
        ctx.beginPath();
        ctx.arc(cx - eyeOffset, cy - 2, 2, 0, Math.PI * 2);
        ctx.arc(cx + eyeOffset, cy - 2, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }, []);

  const startNewGame = useCallback(() => {
    const startSnake: GridPoint[] = [
      { x: 10, y: 10 },
      { x: 9, y: 10 },
      { x: 8, y: 10 },
    ];
    snakeRef.current = startSnake;
    dirRef.current = 'RIGHT';
    nextDirQueueRef.current = [];
    foodRef.current = randomFood(startSnake);
    bonusFoodRef.current = null;
    bonusTicksLeftRef.current = 0;
    scoreRef.current = 0;
    setScore(0);
    setLength(3);
    setPhase('PLAYING');
    gameAudio.playCountdownTick(true);
    drawScene();
  }, [drawScene]);

  const queueDirection = useCallback((nextDir: SnakeDirection) => {
    const queue = nextDirQueueRef.current;
    const referenceDir = queue.length > 0 ? queue[queue.length - 1] : dirRef.current;
    if (nextDir === referenceDir || OPPOSITE_DIR[referenceDir] === nextDir) return;
    if (queue.length < 2) {
      queue.push(nextDir);
    }
  }, []);

  useEffect(() => {
    drawScene();
  }, [drawScene]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        queueDirection('UP');
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        queueDirection('DOWN');
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        queueDirection('LEFT');
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        queueDirection('RIGHT');
      } else if (e.key === ' ') {
        if (phaseRef.current === 'PLAYING') {
          e.preventDefault();
          setPhase('PAUSED');
        } else if (phaseRef.current === 'PAUSED') {
          e.preventDefault();
          setPhase('PLAYING');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [queueDirection]);

  useEffect(() => {
    if (phase !== 'PLAYING') return;
    const interval = window.setInterval(() => {
      const queued = nextDirQueueRef.current.shift();
      if (queued) dirRef.current = queued;

      const snake = snakeRef.current;
      const head = snake[0];
      const d = dirRef.current;
      const nextHead: GridPoint = {
        x: head.x + (d === 'RIGHT' ? 1 : d === 'LEFT' ? -1 : 0),
        y: head.y + (d === 'DOWN' ? 1 : d === 'UP' ? -1 : 0),
      };

      const hitsWall =
        nextHead.x < 0 || nextHead.x >= GRID_SIZE || nextHead.y < 0 || nextHead.y >= GRID_SIZE;
      const willEatFood =
        nextHead.x === foodRef.current.x && nextHead.y === foodRef.current.y;
      const willEatBonus =
        bonusFoodRef.current !== null &&
        nextHead.x === bonusFoodRef.current.x &&
        nextHead.y === bonusFoodRef.current.y;

      const bodyToCheck = willEatFood || willEatBonus ? snake : snake.slice(0, -1);
      const hitsSelf = bodyToCheck.some(
        (seg) => seg.x === nextHead.x && seg.y === nextHead.y,
      );

      if (hitsWall || hitsSelf) {
        setPhase('GAME_OVER');
        gameAudio.playRunnerHit();
        const finalScore = scoreRef.current;
        if (finalScore > bestScore) {
          setBestScore(finalScore);
          if (typeof window !== 'undefined') {
            try {
              window.localStorage.setItem(`onewall_snake_best_${userId}`, String(finalScore));
            } catch {
              // Ignore storage error
            }
          }
        }
        if (finalScore > 0) {
          onScoreSubmitted?.('retro_snake', finalScore, `Length ${snake.length}`);
        }
        return;
      }

      const nextSnake = [nextHead, ...snake];
      if (!willEatFood && !willEatBonus) {
        nextSnake.pop();
      }
      snakeRef.current = nextSnake;

      if (willEatFood) {
        const pts = speedMode === 'turbo' ? 15 : speedMode === 'classic' ? 10 : 8;
        scoreRef.current += pts;
        setScore(scoreRef.current);
        setLength(nextSnake.length);
        foodRef.current = randomFood(nextSnake);
        gameAudio.playRunnerCoin();
        if (!bonusFoodRef.current && nextSnake.length % 5 === 0) {
          bonusFoodRef.current = randomFood([...nextSnake, foodRef.current]);
          bonusTicksLeftRef.current = 36;
        }
      } else if (willEatBonus) {
        scoreRef.current += 35;
        setScore(scoreRef.current);
        setLength(nextSnake.length);
        bonusFoodRef.current = null;
        bonusTicksLeftRef.current = 0;
        gameAudio.playRunnerMilestone();
      } else if (bonusFoodRef.current) {
        bonusTicksLeftRef.current -= 1;
        if (bonusTicksLeftRef.current <= 0) {
          bonusFoodRef.current = null;
        }
      }

      drawScene();
    }, SPEED_MS[speedMode]);

    return () => window.clearInterval(interval);
  }, [bestScore, drawScene, onScoreSubmitted, phase, speedMode, userId]);

  return (
    <div className="rounded-2xl bg-white dark:bg-[#242526] border border-[#DADDE1] dark:border-[#3A3B3C] p-4 sm:p-6 shadow-xs">
      <div className="max-w-xl mx-auto space-y-4">
        {/* Header HUD */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-[#1C1E21] dark:text-[#E4E6EB]">Retro Snake</h2>
            <p className="text-xs text-[#65676B] dark:text-[#B0B3B8]">
              Eat apples, grab golden bonus fruit, and avoid walls or your tail
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="px-3 py-1.5 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] text-center min-w-[70px]">
              <div className="text-[10px] font-semibold text-[#65676B] dark:text-[#B0B3B8]">
                Score
              </div>
              <div className="font-mono text-sm font-bold tabular-nums text-[#1C1E21] dark:text-[#E4E6EB]">
                {score.toLocaleString()}
              </div>
            </div>
            <div className="px-3 py-1.5 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] text-center min-w-[64px]">
              <div className="text-[10px] font-semibold text-[#65676B] dark:text-[#B0B3B8]">
                Length
              </div>
              <div className="font-mono text-sm font-bold tabular-nums text-[#1C1E21] dark:text-[#E4E6EB]">
                {length}
              </div>
            </div>
            <div className="px-3 py-1.5 rounded-lg bg-[#E7F3FF] dark:bg-[#263951] text-center min-w-[70px]">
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

        {/* Speed & Controls Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C]">
            {(['chill', 'classic', 'turbo'] as const).map((tier) => (
              <button
                key={tier}
                type="button"
                disabled={phase === 'PLAYING'}
                onClick={() => setSpeedMode(tier)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold capitalize transition-colors cursor-pointer disabled:cursor-not-allowed ${
                  speedMode === tier
                    ? 'bg-white dark:bg-[#242526] text-[#1877F2] dark:text-[#66A9FF] shadow-xs'
                    : 'text-[#65676B] dark:text-[#B0B3B8] hover:text-[#1C1E21] dark:hover:text-white'
                }`}
              >
                {tier}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {(phase === 'PLAYING' || phase === 'PAUSED') && (
              <button
                type="button"
                onClick={() => setPhase(phase === 'PLAYING' ? 'PAUSED' : 'PLAYING')}
                className="min-h-[40px] px-3.5 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] hover:bg-[#E4E6EB] dark:hover:bg-[#4E4F50] text-xs font-semibold text-[#1C1E21] dark:text-[#E4E6EB] inline-flex items-center gap-1.5 cursor-pointer"
              >
                {phase === 'PLAYING' ? (
                  <>
                    <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    Resume
                  </>
                )}
              </button>
            )}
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

        {/* Arena Canvas */}
        <div className="relative mx-auto w-full max-w-[420px] aspect-square rounded-2xl overflow-hidden border border-slate-800 shadow-sm">
          <canvas
            ref={canvasRef}
            width={CANVAS_PX}
            height={CANVAS_PX}
            className="w-full h-full block"
          />

          {phase === 'TITLE_MENU' && (
            <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-xs flex flex-col items-center justify-center text-center p-6 text-white">
              <h3 className="text-2xl font-extrabold">Ready to Slither</h3>
              <p className="text-xs text-slate-300 mt-1.5 max-w-xs">
                Use Arrow keys, WASD, or the on-screen D-pad. Pick your pace above and start!
              </p>
              <button
                type="button"
                onClick={startNewGame}
                className="mt-4 min-h-[42px] px-6 rounded-lg bg-[#1877F2] hover:bg-[#166FE5] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Play className="w-4 h-4" aria-hidden="true" />
                Start Game
              </button>
            </div>
          )}

          {phase === 'PAUSED' && (
            <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-xs flex flex-col items-center justify-center text-center p-6 text-white">
              <h3 className="text-xl font-extrabold">Paused</h3>
              <div className="mt-4 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setPhase('PLAYING')}
                  className="min-h-[40px] px-5 rounded-lg bg-[#1877F2] hover:bg-[#166FE5] text-white text-xs font-bold cursor-pointer"
                >
                  Resume
                </button>
                <button
                  type="button"
                  onClick={startNewGame}
                  className="min-h-[40px] px-4 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold cursor-pointer"
                >
                  Restart
                </button>
              </div>
            </div>
          )}

          {phase === 'GAME_OVER' && (
            <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-xs flex flex-col items-center justify-center text-center p-6 text-white">
              <h3 className="text-2xl font-extrabold">Game Over</h3>
              <p className="text-sm text-slate-200 mt-1">
                Score:{' '}
                <span className="font-mono font-bold tabular-nums">{score.toLocaleString()}</span> · Length{' '}
                <span className="font-mono font-bold tabular-nums">{length}</span>
              </p>
              <button
                type="button"
                onClick={startNewGame}
                className="mt-4 min-h-[42px] px-5 rounded-lg bg-[#1877F2] hover:bg-[#166FE5] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition-colors"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                Play Again
              </button>
            </div>
          )}
        </div>

        {/* Touch / Click D-pad */}
        <div className="flex flex-col items-center gap-1.5 pt-1">
          <button
            type="button"
            onClick={() => queueDirection('UP')}
            aria-label="Move snake up"
            className="w-12 h-10 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] hover:bg-[#E4E6EB] dark:hover:bg-[#4E4F50] flex items-center justify-center cursor-pointer"
          >
            <ArrowUp className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => queueDirection('LEFT')}
              aria-label="Move snake left"
              className="w-12 h-10 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] hover:bg-[#E4E6EB] dark:hover:bg-[#4E4F50] flex items-center justify-center cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => queueDirection('DOWN')}
              aria-label="Move snake down"
              className="w-12 h-10 rounded-lg bg-[#F0F2F5] dark:bg-[#3A3B3C] hover:bg-[#E4E6EB] dark:hover:bg-[#4E4F50] flex items-center justify-center cursor-pointer"
            >
              <ArrowDown className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => queueDirection('RIGHT')}
              aria-label="Move snake right"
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
