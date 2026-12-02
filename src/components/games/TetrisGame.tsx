import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Crown,
  Flame,
  LogOut,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCw,
  ShieldAlert,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { gameAudio } from '../../lib/gameAudio';

const COLS = 10;
const ROWS = 20;
const CELL_PX = 28;

type TetrominoId = 'I' | 'O' | 'T' | 'S' | 'Z' | 'J' | 'L';
type CellValue = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8; // 1-7 pieces, 8 garbage

const PIECE_IDS: TetrominoId[] = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];

const PIECE_COLOR_INDEX: Record<TetrominoId, CellValue> = {
  I: 1,
  O: 2,
  T: 3,
  S: 4,
  Z: 5,
  J: 6,
  L: 7,
};

const CELL_COLORS: Record<number, { fill: string; highlight: string; shadow: string }> = {
  1: { fill: '#06b6d4', highlight: '#67e8f9', shadow: '#0e7490' }, // I - Cyan
  2: { fill: '#eab308', highlight: '#fde047', shadow: '#a16207' }, // O - Yellow
  3: { fill: '#a855f7', highlight: '#d8b4fe', shadow: '#6b21a8' }, // T - Purple
  4: { fill: '#22c55e', highlight: '#86efac', shadow: '#15803d' }, // S - Green
  5: { fill: '#ef4444', highlight: '#fca5a5', shadow: '#991b1b' }, // Z - Red
  6: { fill: '#3b82f6', highlight: '#93c5fd', shadow: '#1d4ed8' }, // J - Blue
  7: { fill: '#f97316', highlight: '#fdba74', shadow: '#c2410c' }, // L - Orange
  8: { fill: '#64748b', highlight: '#94a3b8', shadow: '#334155' }, // Garbage
};

const SHAPES: Record<TetrominoId, number[][]> = {
  I: [
    [0, 0, 0, 0],
    [1, 1, 1, 1],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ],
  O: [
    [1, 1],
    [1, 1],
  ],
  T: [
    [0, 1, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  S: [
    [0, 1, 1],
    [1, 1, 0],
    [0, 0, 0],
  ],
  Z: [
    [1, 1, 0],
    [0, 1, 1],
    [0, 0, 0],
  ],
  J: [
    [1, 0, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  L: [
    [0, 0, 1],
    [1, 1, 1],
    [0, 0, 0],
  ],
};

interface ActivePiece {
  type: TetrominoId;
  matrix: number[][];
  x: number;
  y: number;
}

interface TetrisPlayerState {
  clientId: string;
  userId: string;
  name: string;
  avatarUrl: string;
  ready: boolean;
  alive: boolean;
  spectating: boolean;
  score: number;
  lines: number;
  level: number;
  boardCompact: string;
  wins: number;
}

interface TetrisRoomState {
  code: string;
  name: string;
  hostClientId: string;
  maxPlayers: number;
  isPrivate: boolean;
  status: 'waiting' | 'countdown' | 'playing' | 'finished';
  countdownValue: number;
  winnerUserId: string | null;
  winnerName: string | null;
  players: TetrisPlayerState[];
}

interface PublicRoomSummary {
  code: string;
  name: string;
  status: 'waiting' | 'countdown' | 'playing' | 'finished';
  playerCount: number;
  maxPlayers: number;
  hostName: string;
}

interface TetrisGameProps {
  userId: string;
  displayName: string;
  avatarUrl: string | null;
  initialBestScore?: number;
  initialMode?: 'solo' | 'multiplayer';
  initialRoomCode?: string;
  onScoreSubmitted?: (game: 'tetris_solo' | 'tetris_multi', score: number, meta: string) => void;
}

function createEmptyBoard(): CellValue[][] {
  return Array.from({ length: ROWS }, () => Array<CellValue>(COLS).fill(0));
}

function cloneMatrix(matrix: number[][]): number[][] {
  return matrix.map((row) => row.slice());
}

function rotateMatrixCW(matrix: number[][]): number[][] {
  const n = matrix.length;
  const res = Array.from({ length: n }, () => Array<number>(n).fill(0));
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      res[c][n - 1 - r] = matrix[r][c];
    }
  }
  return res;
}

function seededRandom(seedRef: { current: number }): number {
  let t = (seedRef.current += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function createSevenBag(seedRef?: { current: number }): TetrominoId[] {
  const bag = PIECE_IDS.slice();
  for (let i = bag.length - 1; i > 0; i -= 1) {
    const rand = seedRef ? seededRandom(seedRef) : Math.random();
    const j = Math.floor(rand * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  return bag;
}

function collides(board: CellValue[][], matrix: number[][], offsetX: number, offsetY: number): boolean {
  for (let r = 0; r < matrix.length; r += 1) {
    for (let c = 0; c < matrix[r].length; c += 1) {
      if (!matrix[r][c]) continue;
      const x = offsetX + c;
      const y = offsetY + r;
      if (x < 0 || x >= COLS || y >= ROWS) return true;
      if (y >= 0 && board[y][x] !== 0) return true;
    }
  }
  return false;
}

function encodeBoardCompact(board: CellValue[][], active: ActivePiece | null): string {
  const copy = board.map((row) => row.slice());
  if (active) {
    const colorIdx = PIECE_COLOR_INDEX[active.type];
    for (let r = 0; r < active.matrix.length; r += 1) {
      for (let c = 0; c < active.matrix[r].length; c += 1) {
        if (!active.matrix[r][c]) continue;
        const x = active.x + c;
        const y = active.y + r;
        if (y >= 0 && y < ROWS && x >= 0 && x < COLS) {
          copy[y][x] = colorIdx;
        }
      }
    }
  }
  let out = '';
  for (let r = 0; r < ROWS; r += 1) {
    for (let c = 0; c < COLS; c += 1) {
      const val = copy[r][c];
      out += val === 8 ? 'G' : String(val);
    }
  }
  return out;
}

function MiniPiecePreview({ type }: { type: TetrominoId | null }) {
  if (!type) {
    return (
      <div className="w-16 h-12 rounded-lg bg-slate-950/70 border border-slate-800 flex items-center justify-center text-[10px] text-slate-500">
        Empty
      </div>
    );
  }
  const shape = SHAPES[type];
  const color = CELL_COLORS[PIECE_COLOR_INDEX[type]];
  return (
    <div className="w-16 h-12 rounded-lg bg-slate-950/70 border border-slate-800 flex items-center justify-center p-1.5">
      <div
        className="grid gap-[1.5px]"
        style={{
          gridTemplateColumns: `repeat(${shape[0].length}, minmax(0, 1fr))`,
        }}
      >
        {shape.flatMap((row, rIdx) =>
          row.map((val, cIdx) => (
            <span
              key={`${rIdx}-${cIdx}`}
              className="w-2.5 h-2.5 rounded-[2px]"
              style={{
                backgroundColor: val ? color.fill : 'transparent',
                boxShadow: val ? `inset 0 1px 0 ${color.highlight}` : undefined,
              }}
            />
          )),
        )}
      </div>
    </div>
  );
}

function OpponentMiniBoard({ player }: { player: TetrisPlayerState }) {
  const cells = useMemo(() => {
    const raw = (player.boardCompact || '').padEnd(200, '0');
    const arr: number[] = [];
    for (let i = 0; i < 200; i += 1) {
      const ch = raw[i];
      if (ch === 'G') arr.push(8);
      else arr.push(Number(ch) || 0);
    }
    return arr;
  }, [player.boardCompact]);

  return (
    <div
      className={`rounded-2xl p-2.5 border transition-colors ${
        player.alive
          ? 'bg-slate-900/90 border-slate-700/80'
          : 'bg-slate-950/80 border-rose-900/60 opacity-75'
      }`}
    >
      <div className="flex items-center justify-between gap-1.5 mb-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              player.alive ? 'bg-emerald-400' : 'bg-rose-500'
            }`}
          />
          <span className="text-xs font-bold text-white truncate">{player.name}</span>
        </div>
        <span className="text-[11px] font-mono font-semibold text-amber-300 tabular-nums shrink-0">
          {player.score.toLocaleString()}
        </span>
      </div>

      <div className="relative mx-auto w-[92px] h-[184px] rounded-lg bg-slate-950 border border-slate-800 p-[2px] grid grid-cols-10 gap-[1px]">
        {cells.map((val, idx) => (
          <div
            key={idx}
            className="w-full h-full rounded-[1px]"
            style={{
              backgroundColor: val ? CELL_COLORS[val]?.fill || '#64748b' : 'rgba(30,41,59,0.35)',
            }}
          />
        ))}
        {!player.alive && (
          <div className="absolute inset-0 bg-slate-950/75 rounded-lg flex items-center justify-center">
            <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[11px] font-extrabold tracking-wider">
              KO
            </span>
          </div>
        )}
      </div>
      <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400 tabular-nums">
        <span>Lines {player.lines}</span>
        <span>Lv {player.level}</span>
      </div>
    </div>
  );
}

export function TetrisGame({
  userId,
  displayName,
  avatarUrl,
  initialBestScore = 0,
  initialMode = 'solo',
  initialRoomCode,
  onScoreSubmitted,
}: TetrisGameProps) {
  const [mode, setMode] = useState<'solo' | 'multiplayer'>(initialMode);
  const [soloPhase, setSoloPhase] = useState<'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER'>(
    'TITLE_MENU',
  );
  const [muted, setMuted] = useState(() => gameAudio.isMuted());

  const [score, setScore] = useState(0);
  const [lines, setLines] = useState(0);
  const [level, setLevel] = useState(1);
  const [bestScore, setBestScore] = useState(() => {
    if (typeof window === 'undefined') return initialBestScore;
    try {
      const saved = Number(window.localStorage.getItem(`onewall_tetris_best_${userId}`) || 0);
      return Math.max(initialBestScore, saved);
    } catch {
      return initialBestScore;
    }
  });
  const [holdType, setHoldType] = useState<TetrominoId | null>(null);
  const [nextQueue, setNextQueue] = useState<TetrominoId[]>(['T', 'I', 'L']);
  const [incomingGarbage, setIncomingGarbage] = useState(0);
  const [attackNotice, setAttackNotice] = useState<string | null>(null);

  // Multiplayer WebSocket state
  const [wsStatus, setWsStatus] = useState<'disconnected' | 'connecting' | 'connected'>('disconnected');
  const [myClientId, setMyClientId] = useState<string | null>(null);
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [activeRoom, setActiveRoom] = useState<TetrisRoomState | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [roomNameDraft, setRoomNameDraft] = useState('');
  const [roomMaxPlayers, setRoomMaxPlayers] = useState<number>(4);
  const [roomPrivate, setRoomPrivate] = useState(false);
  const [joinCodeDraft, setJoinCodeDraft] = useState(() => (initialRoomCode ? initialRoomCode.toUpperCase() : ''));
  const [copiedCode, setCopiedCode] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const pendingAutoJoinCodeRef = useRef<string | null>(
    initialRoomCode ? initialRoomCode.trim().toUpperCase() : null,
  );
  const modeRef = useRef(mode);
  modeRef.current = mode;

  // Mutable engine refs for smooth 60fps loop
  const boardRef = useRef<CellValue[][]>(createEmptyBoard());
  const activePieceRef = useRef<ActivePiece | null>(null);
  const bagRef = useRef<TetrominoId[]>([]);
  const seedRef = useRef<number>(Date.now());
  const holdRef = useRef<TetrominoId | null>(null);
  const canHoldRef = useRef<boolean>(true);
  const scoreRef = useRef<number>(0);
  const linesRef = useRef<number>(0);
  const levelRef = useRef<number>(1);
  const pendingGarbageRef = useRef<number>(0);
  const isPlayingRef = useRef<boolean>(false);
  const isPausedRef = useRef<boolean>(false);
  const dropTimerMsRef = useRef<number>(0);
  const lastFrameMsRef = useRef<number>(0);
  const rafRef = useRef<number | null>(null);
  const lastBoardEmitMsRef = useRef<number>(0);
  const clearFlashRowsRef = useRef<number[]>([]);
  const clearFlashUntilRef = useRef<number>(0);
  const attackNoticeTimerRef = useRef<number | null>(null);

  const persistBestScore = useCallback(
    (nextScore: number, nextLines: number) => {
      setBestScore((prev) => {
        const updated = Math.max(prev, nextScore);
        try {
          window.localStorage.setItem(`onewall_tetris_best_${userId}`, String(updated));
        } catch {
          // Ignore storage error
        }
        return updated;
      });
      onScoreSubmitted?.('tetris_solo', nextScore, `${nextLines} lines`);
    },
    [onScoreSubmitted, userId],
  );

  const sendWs = useCallback((payload: unknown) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const pullNextPieceType = useCallback((useSeed: boolean): TetrominoId => {
    if (bagRef.current.length < 7) {
      bagRef.current.push(...createSevenBag(useSeed ? seedRef : undefined));
    }
    const next = bagRef.current.shift() || 'T';
    setNextQueue(bagRef.current.slice(0, 3));
    return next;
  }, []);

  const spawnPiece = useCallback(
    (type: TetrominoId): boolean => {
      const matrix = cloneMatrix(SHAPES[type]);
      const startX = Math.floor((COLS - matrix[0].length) / 2);
      const startY = type === 'I' ? -1 : 0;
      if (collides(boardRef.current, matrix, startX, startY)) {
        activePieceRef.current = null;
        return false;
      }
      activePieceRef.current = { type, matrix, x: startX, y: startY };
      canHoldRef.current = true;
      return true;
    },
    [],
  );

  const emitBoardState = useCallback(
    (clearedLines = 0, force = false) => {
      if (modeRef.current !== 'multiplayer') return;
      const now = performance.now();
      if (!force && clearedLines === 0 && now - lastBoardEmitMsRef.current < 140) return;
      lastBoardEmitMsRef.current = now;
      sendWs({
        type: 'game:update',
        boardCompact: encodeBoardCompact(boardRef.current, activePieceRef.current),
        score: scoreRef.current,
        lines: linesRef.current,
        level: levelRef.current,
        clearedLines,
      });
    },
    [sendWs],
  );

  const triggerTopOut = useCallback(() => {
    isPlayingRef.current = false;
    isPausedRef.current = false;
    gameAudio.playTetrisGameOver();
    if (modeRef.current === 'solo') {
      setSoloPhase('GAME_OVER');
      persistBestScore(scoreRef.current, linesRef.current);
    } else {
      sendWs({
        type: 'game:topout',
        score: scoreRef.current,
        lines: linesRef.current,
        boardCompact: encodeBoardCompact(boardRef.current, null),
      });
    }
  }, [persistBestScore, sendWs]);

  const applyPendingGarbage = useCallback(() => {
    const count = pendingGarbageRef.current;
    if (count <= 0) return;
    pendingGarbageRef.current = 0;
    setIncomingGarbage(0);
    const holeCol = Math.floor(Math.random() * COLS);
    for (let i = 0; i < count; i += 1) {
      boardRef.current.shift();
      const garbageRow: CellValue[] = Array.from({ length: COLS }, (_, colIdx) =>
        colIdx === holeCol ? 0 : 8,
      );
      boardRef.current.push(garbageRow);
    }
    gameAudio.playTetrisGarbage();
  }, []);

  const lockActivePiece = useCallback(() => {
    const active = activePieceRef.current;
    if (!active) return;

    const colorIdx = PIECE_COLOR_INDEX[active.type];
    for (let r = 0; r < active.matrix.length; r += 1) {
      for (let c = 0; c < active.matrix[r].length; c += 1) {
        if (!active.matrix[r][c]) continue;
        const x = active.x + c;
        const y = active.y + r;
        if (y < 0) {
          triggerTopOut();
          return;
        }
        if (y < ROWS && x >= 0 && x < COLS) {
          boardRef.current[y][x] = colorIdx;
        }
      }
    }

    // Check full rows
    const fullRows: number[] = [];
    for (let r = 0; r < ROWS; r += 1) {
      if (boardRef.current[r].every((cell) => cell !== 0)) {
        fullRows.push(r);
      }
    }

    if (fullRows.length > 0) {
      clearFlashRowsRef.current = fullRows;
      clearFlashUntilRef.current = performance.now() + 140;
      const remaining = boardRef.current.filter((_, idx) => !fullRows.includes(idx));
      while (remaining.length < ROWS) {
        remaining.unshift(Array<CellValue>(COLS).fill(0));
      }
      boardRef.current = remaining;

      const lineScores = [0, 100, 300, 500, 800];
      const earned = (lineScores[fullRows.length] || 800) * levelRef.current;
      scoreRef.current += earned;
      linesRef.current += fullRows.length;
      levelRef.current = Math.floor(linesRef.current / 10) + 1;
      setScore(scoreRef.current);
      setLines(linesRef.current);
      setLevel(levelRef.current);
      gameAudio.playTetrisClear(fullRows.length);

      // Cancel incoming garbage with cleared lines in multiplayer
      if (modeRef.current === 'multiplayer' && pendingGarbageRef.current > 0) {
        const reduced = Math.max(0, pendingGarbageRef.current - fullRows.length);
        pendingGarbageRef.current = reduced;
        setIncomingGarbage(reduced);
      }
    } else {
      gameAudio.playTetrisDrop();
      if (modeRef.current === 'multiplayer') {
        applyPendingGarbage();
      }
    }

    const nextType = pullNextPieceType(modeRef.current === 'multiplayer');
    const spawned = spawnPiece(nextType);
    emitBoardState(fullRows.length, true);
    if (!spawned) {
      triggerTopOut();
    }
  }, [applyPendingGarbage, emitBoardState, pullNextPieceType, spawnPiece, triggerTopOut]);

  const startFreshBoard = useCallback(
    (seed?: number) => {
      seedRef.current = seed ?? Math.floor(Math.random() * 1_000_000_000);
      boardRef.current = createEmptyBoard();
      bagRef.current = createSevenBag(seed !== undefined ? seedRef : undefined);
      holdRef.current = null;
      canHoldRef.current = true;
      scoreRef.current = 0;
      linesRef.current = 0;
      levelRef.current = 1;
      pendingGarbageRef.current = 0;
      dropTimerMsRef.current = 0;
      setHoldType(null);
      setScore(0);
      setLines(0);
      setLevel(1);
      setIncomingGarbage(0);
      setAttackNotice(null);

      const firstType = pullNextPieceType(seed !== undefined);
      spawnPiece(firstType);
      isPlayingRef.current = true;
      isPausedRef.current = false;
      if (seed === undefined) {
        setSoloPhase('PLAYING');
      }
      emitBoardState(0, true);
    },
    [emitBoardState, pullNextPieceType, spawnPiece],
  );

  // Piece controls
  const movePiece = useCallback(
    (dx: number) => {
      if (!isPlayingRef.current || isPausedRef.current || !activePieceRef.current) return;
      const p = activePieceRef.current;
      if (!collides(boardRef.current, p.matrix, p.x + dx, p.y)) {
        p.x += dx;
        gameAudio.playTetrisMove();
        emitBoardState(0);
      }
    },
    [emitBoardState],
  );

  const rotatePiece = useCallback(() => {
    if (!isPlayingRef.current || isPausedRef.current || !activePieceRef.current) return;
    const p = activePieceRef.current;
    if (p.type === 'O') return;
    const rotated = rotateMatrixCW(p.matrix);
    const kicks = [0, -1, 1, -2, 2];
    for (const kickX of kicks) {
      if (!collides(boardRef.current, rotated, p.x + kickX, p.y)) {
        p.matrix = rotated;
        p.x += kickX;
        gameAudio.playTetrisRotate();
        emitBoardState(0);
        return;
      }
    }
    if (!collides(boardRef.current, rotated, p.x, p.y - 1)) {
      p.matrix = rotated;
      p.y -= 1;
      gameAudio.playTetrisRotate();
      emitBoardState(0);
    }
  }, [emitBoardState]);

  const softDrop = useCallback(() => {
    if (!isPlayingRef.current || isPausedRef.current || !activePieceRef.current) return;
    const p = activePieceRef.current;
    if (!collides(boardRef.current, p.matrix, p.x, p.y + 1)) {
      p.y += 1;
      scoreRef.current += 1;
      setScore(scoreRef.current);
      dropTimerMsRef.current = 0;
    } else {
      lockActivePiece();
    }
  }, [lockActivePiece]);

  const hardDrop = useCallback(() => {
    if (!isPlayingRef.current || isPausedRef.current || !activePieceRef.current) return;
    const p = activePieceRef.current;
    let dropped = 0;
    while (!collides(boardRef.current, p.matrix, p.x, p.y + 1)) {
      p.y += 1;
      dropped += 1;
    }
    scoreRef.current += dropped * 2;
    setScore(scoreRef.current);
    lockActivePiece();
  }, [lockActivePiece]);

  const holdActivePiece = useCallback(() => {
    if (!isPlayingRef.current || isPausedRef.current || !activePieceRef.current || !canHoldRef.current) {
      return;
    }
    const currentType = activePieceRef.current.type;
    const prevHold = holdRef.current;
    holdRef.current = currentType;
    setHoldType(currentType);

    if (prevHold) {
      spawnPiece(prevHold);
    } else {
      const next = pullNextPieceType(modeRef.current === 'multiplayer');
      spawnPiece(next);
    }
    canHoldRef.current = false;
    gameAudio.playTetrisRotate();
    emitBoardState(0);
  }, [emitBoardState, pullNextPieceType, spawnPiece]);

  const toggleSoloPause = useCallback(() => {
    if (modeRef.current !== 'solo') return;
    if (soloPhase === 'PLAYING') {
      isPausedRef.current = true;
      setSoloPhase('PAUSED');
    } else if (soloPhase === 'PAUSED') {
      isPausedRef.current = false;
      lastFrameMsRef.current = performance.now();
      setSoloPhase('PLAYING');
    }
  }, [soloPhase]);

  // Keyboard listener when playing
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (!isPlayingRef.current && soloPhase !== 'PAUSED') return;

      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        movePiece(-1);
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        movePiece(1);
      } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W' || e.key === 'x' || e.key === 'X') {
        e.preventDefault();
        rotatePiece();
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        softDrop();
      } else if (e.key === ' ') {
        e.preventDefault();
        hardDrop();
      } else if (e.key === 'c' || e.key === 'C' || e.key === 'Shift') {
        e.preventDefault();
        holdActivePiece();
      } else if ((e.key === 'p' || e.key === 'P' || e.key === 'Escape') && modeRef.current === 'solo') {
        e.preventDefault();
        toggleSoloPause();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hardDrop, holdActivePiece, movePiece, rotatePiece, softDrop, soloPhase, toggleSoloPause]);

  // Canvas render & gravity loop
  useEffect(() => {
    const drawBlock = (
      ctx: CanvasRenderingContext2D,
      gx: number,
      gy: number,
      colorId: number,
      alpha = 1,
    ) => {
      const palette = CELL_COLORS[colorId] || CELL_COLORS[8];
      const px = gx * CELL_PX;
      const py = gy * CELL_PX;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = palette.fill;
      ctx.fillRect(px + 1, py + 1, CELL_PX - 2, CELL_PX - 2);
      ctx.fillStyle = palette.highlight;
      ctx.fillRect(px + 2, py + 2, CELL_PX - 4, 4);
      ctx.fillStyle = palette.shadow;
      ctx.fillRect(px + 2, py + CELL_PX - 6, CELL_PX - 4, 4);
      ctx.restore();
    };

    const tick = (now: number) => {
      if (!lastFrameMsRef.current) lastFrameMsRef.current = now;
      const dt = Math.min(100, now - lastFrameMsRef.current);
      lastFrameMsRef.current = now;

      if (isPlayingRef.current && !isPausedRef.current && activePieceRef.current) {
        const dropInterval = Math.max(95, 760 - (levelRef.current - 1) * 62);
        dropTimerMsRef.current += dt;
        if (dropTimerMsRef.current >= dropInterval) {
          dropTimerMsRef.current = 0;
          const p = activePieceRef.current;
          if (!collides(boardRef.current, p.matrix, p.x, p.y + 1)) {
            p.y += 1;
            emitBoardState(0);
          } else {
            lockActivePiece();
          }
        }
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const width = COLS * CELL_PX;
          const height = ROWS * CELL_PX;
          ctx.fillStyle = '#090d1a';
          ctx.fillRect(0, 0, width, height);

          // Subtle background grid
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
          ctx.lineWidth = 1;
          for (let c = 1; c < COLS; c += 1) {
            ctx.beginPath();
            ctx.moveTo(c * CELL_PX + 0.5, 0);
            ctx.lineTo(c * CELL_PX + 0.5, height);
            ctx.stroke();
          }
          for (let r = 1; r < ROWS; r += 1) {
            ctx.beginPath();
            ctx.moveTo(0, r * CELL_PX + 0.5);
            ctx.lineTo(width, r * CELL_PX + 0.5);
            ctx.stroke();
          }

          // Locked board cells
          const board = boardRef.current;
          for (let r = 0; r < ROWS; r += 1) {
            for (let c = 0; c < COLS; c += 1) {
              const cell = board[r][c];
              if (cell !== 0) {
                drawBlock(ctx, c, r, cell, 1);
              }
            }
          }

          // Ghost piece + Active piece
          const active = activePieceRef.current;
          if (active) {
            let ghostY = active.y;
            while (!collides(board, active.matrix, active.x, ghostY + 1)) {
              ghostY += 1;
            }
            const colorIdx = PIECE_COLOR_INDEX[active.type];
            for (let r = 0; r < active.matrix.length; r += 1) {
              for (let c = 0; c < active.matrix[r].length; c += 1) {
                if (!active.matrix[r][c]) continue;
                const drawX = active.x + c;
                const drawGhostY = ghostY + r;
                if (drawGhostY >= 0 && drawGhostY < ROWS) {
                  ctx.strokeStyle = CELL_COLORS[colorIdx].highlight;
                  ctx.lineWidth = 1.5;
                  ctx.globalAlpha = 0.35;
                  ctx.strokeRect(
                    drawX * CELL_PX + 2,
                    drawGhostY * CELL_PX + 2,
                    CELL_PX - 4,
                    CELL_PX - 4,
                  );
                  ctx.globalAlpha = 1;
                }
                const drawY = active.y + r;
                if (drawY >= 0 && drawY < ROWS) {
                  drawBlock(ctx, drawX, drawY, colorIdx, 1);
                }
              }
            }
          }

          // Flash line clear glow
          if (now < clearFlashUntilRef.current && clearFlashRowsRef.current.length > 0) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
            ctx.fillRect(0, 0, width, height);
          }
        }
      }

      rafRef.current = window.requestAnimationFrame(tick);
    };

    rafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
      if (attackNoticeTimerRef.current) {
        window.clearTimeout(attackNoticeTimerRef.current);
      }
    };
  }, [emitBoardState, lockActivePiece]);

  // Multiplayer WebSocket lifecycle
  useEffect(() => {
    if (mode !== 'multiplayer') {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsStatus('disconnected');
      setActiveRoom(null);
      return;
    }

    let cancelled = false;
    setWsStatus('connecting');
    setRoomError(null);

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws/games`);
    wsRef.current = ws;

    ws.onopen = () => {
      if (cancelled) {
        ws.close();
        return;
      }
      setWsStatus('connected');
      ws.send(
        JSON.stringify({
          type: 'hello',
          userId,
          name: displayName,
          avatarUrl: avatarUrl || '',
        }),
      );
    };

    ws.onmessage = (event) => {
      if (cancelled) return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(event.data)) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(msg.type || '');
      if (type === 'connected' || type === 'hello:ack') {
        if (typeof msg.clientId === 'string') setMyClientId(msg.clientId);
        if (Array.isArray(msg.rooms)) setPublicRooms(msg.rooms as PublicRoomSummary[]);
        if (type === 'hello:ack' && pendingAutoJoinCodeRef.current) {
          const codeToJoin = pendingAutoJoinCodeRef.current;
          pendingAutoJoinCodeRef.current = null;
          ws.send(JSON.stringify({ type: 'room:join', code: codeToJoin }));
        }
        return;
      }
      if (type === 'lobby:rooms') {
        if (Array.isArray(msg.rooms)) setPublicRooms(msg.rooms as PublicRoomSummary[]);
        return;
      }
      if (type === 'room:left') {
        setActiveRoom(null);
        isPlayingRef.current = false;
        return;
      }
      if (type === 'error') {
        setRoomError(String(msg.message || 'Multiplayer error'));
        return;
      }
      if (type === 'room:state') {
        const room = msg.room as TetrisRoomState;
        setActiveRoom(room);
        setRoomError(null);
        if (room.status === 'countdown') {
          gameAudio.playCountdownTick(false);
        } else if (room.status === 'waiting') {
          isPlayingRef.current = false;
        }
        return;
      }
      if (type === 'match:start') {
        gameAudio.playCountdownTick(true);
        startFreshBoard(Number(msg.seed) || Date.now());
        return;
      }
      if (type === 'room:board') {
        const targetId = String(msg.clientId || '');
        setActiveRoom((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            players: prev.players.map((p) =>
              p.clientId === targetId
                ? {
                    ...p,
                    score: Number(msg.score) || 0,
                    lines: Number(msg.lines) || 0,
                    level: Number(msg.level) || 1,
                    boardCompact: String(msg.boardCompact || p.boardCompact),
                  }
                : p,
            ),
          };
        });
        return;
      }
      if (type === 'game:garbage') {
        const count = Math.max(1, Number(msg.lines) || 1);
        const fromName = String(msg.fromName || 'Opponent');
        pendingGarbageRef.current += count;
        setIncomingGarbage(pendingGarbageRef.current);
        setAttackNotice(`+${count} attack line${count > 1 ? 's' : ''} from ${fromName}!`);
        if (attackNoticeTimerRef.current) {
          window.clearTimeout(attackNoticeTimerRef.current);
        }
        attackNoticeTimerRef.current = window.setTimeout(() => setAttackNotice(null), 2200);
        gameAudio.playTetrisGarbage();
        return;
      }
      if (type === 'match:over') {
        isPlayingRef.current = false;
        const won = Boolean(msg.winnerUserId && msg.winnerUserId === userId);
        if (won) {
          gameAudio.playTetrisClear(4);
          onScoreSubmitted?.('tetris_multi', scoreRef.current, `${linesRef.current} lines`);
        }
      }
    };

    ws.onclose = () => {
      if (!cancelled) {
        setWsStatus('disconnected');
        isPlayingRef.current = false;
      }
    };

    return () => {
      cancelled = true;
      ws.close();
      wsRef.current = null;
    };
  }, [avatarUrl, displayName, mode, onScoreSubmitted, startFreshBoard, userId]);

  const handleToggleMute = () => {
    const next = !muted;
    gameAudio.setMuted(next);
    setMuted(next);
  };

  const handleSwitchMode = (nextMode: 'solo' | 'multiplayer') => {
    if (nextMode === mode) return;
    isPlayingRef.current = false;
    isPausedRef.current = false;
    boardRef.current = createEmptyBoard();
    activePieceRef.current = null;
    setSoloPhase('TITLE_MENU');
    setMode(nextMode);
  };

  const myPlayer = activeRoom?.players.find((p) => p.clientId === myClientId) ?? null;
  const isHost = Boolean(activeRoom && myClientId && activeRoom.hostClientId === myClientId);
  const opponents = activeRoom?.players.filter((p) => p.clientId !== myClientId) ?? [];

  const handleCopyRoomCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      setCopiedCode(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Mode & Audio Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-2xl bg-[#0f172a]/85 backdrop-blur-xl border border-white/10 text-white shadow-sm">
        <div className="flex items-center gap-1.5 bg-slate-900/75 p-1 rounded-xl border border-white/10">
          <button
            type="button"
            onClick={() => handleSwitchMode('solo')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
              mode === 'solo'
                ? 'bg-[#881337] text-white shadow-xs'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Zap className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Solo Arcade</span>
          </button>
          <button
            type="button"
            onClick={() => handleSwitchMode('multiplayer')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
              mode === 'multiplayer'
                ? 'bg-[#881337] text-white shadow-xs'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Swords className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Multiplayer Arena</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {mode === 'multiplayer' && (
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                wsStatus === 'connected'
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : wsStatus === 'connecting'
                    ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                    : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  wsStatus === 'connected'
                    ? 'bg-emerald-400'
                    : wsStatus === 'connecting'
                      ? 'bg-amber-400'
                      : 'bg-rose-400'
                }`}
              />
              {wsStatus === 'connected'
                ? 'Live Server'
                : wsStatus === 'connecting'
                  ? 'Connecting...'
                  : 'Offline'}
            </span>
          )}
          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={muted ? 'Unmute game sounds' : 'Mute game sounds'}
            className="min-h-[38px] min-w-[38px] px-2.5 rounded-xl bg-slate-900/75 border border-white/10 text-slate-200 hover:text-white flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            <span className="hidden sm:inline">{muted ? 'Muted' : 'SFX On'}</span>
          </button>
        </div>
      </div>

      {/* Multiplayer Lobby when not in a room */}
      {mode === 'multiplayer' && !activeRoom ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Create / Join Controls */}
          <div className="lg:col-span-5 space-y-4">
            <div className="p-4 rounded-2xl bg-[#0f172a]/85 backdrop-blur-xl border border-white/10 text-white space-y-3 shadow-sm">
              <div className="flex items-center gap-2">
                <Plus className="w-4 h-4 text-rose-400" aria-hidden="true" />
                <h3 className="text-sm font-bold">Create Battle Room</h3>
              </div>
              <input
                type="text"
                value={roomNameDraft}
                onChange={(e) => setRoomNameDraft(e.target.value)}
                maxLength={40}
                placeholder={`${displayName}'s Arena`}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-slate-950/75 border border-white/12 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-400"
              />
              <div className="flex items-center justify-between gap-3">
                <label className="text-xs text-slate-300 font-medium">
                  Max Players
                  <select
                    value={roomMaxPlayers}
                    onChange={(e) => setRoomMaxPlayers(Number(e.target.value))}
                    className="ml-2 px-2.5 py-1.5 rounded-lg bg-slate-950/75 border border-white/12 text-xs text-white"
                  >
                    <option value={2}>2 (1v1 Duel)</option>
                    <option value={4}>4 Players</option>
                    <option value={6}>6 Players</option>
                  </select>
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={roomPrivate}
                    onChange={(e) => setRoomPrivate(e.target.checked)}
                    className="rounded border-slate-600"
                  />
                  Private code only
                </label>
              </div>
              <button
                type="button"
                disabled={wsStatus !== 'connected'}
                onClick={() =>
                  sendWs({
                    type: 'room:create',
                    name: roomNameDraft,
                    maxPlayers: roomMaxPlayers,
                    isPrivate: roomPrivate,
                  })
                }
                className="w-full min-h-[44px] rounded-xl bg-[#881337] hover:bg-[#9F1239] disabled:opacity-50 text-white text-sm font-bold cursor-pointer transition-colors"
              >
                Create Room
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-[#0f172a]/85 backdrop-blur-xl border border-white/10 text-white space-y-3 shadow-sm">
              <h3 className="text-sm font-bold">Join by Room Code</h3>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={joinCodeDraft}
                  onChange={(e) => setJoinCodeDraft(e.target.value.toUpperCase())}
                  maxLength={8}
                  placeholder="Enter 6-char code"
                  className="flex-1 min-h-[42px] px-3 py-2 rounded-xl bg-slate-950/75 border border-white/12 text-sm font-mono uppercase text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-400"
                />
                <button
                  type="button"
                  disabled={wsStatus !== 'connected' || !joinCodeDraft.trim()}
                  onClick={() => sendWs({ type: 'room:join', code: joinCodeDraft })}
                  className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                >
                  Join
                </button>
              </div>
              {roomError && (
                <p className="text-xs text-rose-300 bg-rose-950/50 border border-rose-800/70 rounded-lg px-3 py-2">
                  {roomError}
                </p>
              )}
            </div>
          </div>

          {/* Live Public Rooms List */}
          <div className="lg:col-span-7 p-4 rounded-2xl bg-[#0f172a]/85 backdrop-blur-xl border border-white/10 text-white space-y-3 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                <h3 className="text-sm font-bold">Live Multiplayer Rooms</h3>
              </div>
              <button
                type="button"
                onClick={() => sendWs({ type: 'room:list' })}
                className="min-h-[34px] px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-300 hover:text-white inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Refresh</span>
              </button>
            </div>

            {publicRooms.length === 0 ? (
              <div className="py-12 text-center space-y-2 border border-dashed border-slate-800 rounded-2xl">
                <Swords className="w-8 h-8 text-slate-500 mx-auto" aria-hidden="true" />
                <p className="text-sm font-semibold text-slate-200">No open rooms yet</p>
                <p className="text-xs text-slate-400 max-w-xs mx-auto">
                  Create a room on the left and share the 6-character code with friends on ONEWALL to battle!
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {publicRooms.map((room) => (
                  <div
                    key={room.code}
                    className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-white truncate">{room.name}</span>
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-[11px] font-mono text-slate-300">
                          {room.code}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Host: {room.hostName} · {room.playerCount}/{room.maxPlayers} players ·{' '}
                        {room.status === 'playing' ? 'In Progress' : 'Waiting'}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={room.playerCount >= room.maxPlayers}
                      onClick={() => sendWs({ type: 'room:join', code: room.code })}
                      className="min-h-[38px] px-3.5 rounded-xl bg-[#881337] hover:bg-[#9F1239] disabled:opacity-50 text-white text-xs font-bold shrink-0 cursor-pointer"
                    >
                      {room.status === 'playing' ? 'Spectate' : 'Join'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Active Game Arena (Solo OR Active Multiplayer Room) */
        <div className="space-y-4">
          {/* Multiplayer Room Header Strip */}
          {mode === 'multiplayer' && activeRoom && (
            <div className="p-3.5 rounded-2xl bg-[#0f172a]/85 backdrop-blur-xl border border-white/10 text-white flex flex-wrap items-center justify-between gap-3 shadow-sm">
              <div className="flex items-center gap-3 min-w-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-bold text-white truncate">{activeRoom.name}</h3>
                    <button
                      type="button"
                      onClick={() => void handleCopyRoomCode(activeRoom.code)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-mono text-amber-300 cursor-pointer"
                    >
                      <span>{activeRoom.code}</span>
                      {copiedCode ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    </button>
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {activeRoom.players.length}/{activeRoom.maxPlayers} players ·{' '}
                    {activeRoom.status === 'waiting'
                      ? 'Waiting in lobby'
                      : activeRoom.status === 'countdown'
                        ? `Starting in ${activeRoom.countdownValue}...`
                        : activeRoom.status === 'playing'
                          ? 'Battle live — clear 2+ lines to send garbage!'
                          : `Winner: ${activeRoom.winnerName || 'Match ended'}`}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeRoom.status === 'waiting' && (
                  <>
                    <button
                      type="button"
                      onClick={() => sendWs({ type: 'room:ready' })}
                      className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                        myPlayer?.ready
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                      }`}
                    >
                      {myPlayer?.ready ? 'Ready ✓' : 'Mark Ready'}
                    </button>
                    {isHost && (
                      <button
                        type="button"
                        disabled={activeRoom.players.length < 2}
                        onClick={() => sendWs({ type: 'room:start' })}
                        className="min-h-[38px] px-4 rounded-xl bg-[#881337] hover:bg-[#9F1239] disabled:opacity-45 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Start Battle</span>
                      </button>
                    )}
                  </>
                )}
                {activeRoom.status === 'finished' && (
                  <button
                    type="button"
                    onClick={() => sendWs({ type: 'room:rematch' })}
                    className="min-h-[38px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Play Rematch</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => sendWs({ type: 'room:leave' })}
                  className="min-h-[38px] px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Leave</span>
                </button>
              </div>
            </div>
          )}

          {roomError && (
            <p className="text-xs text-rose-300 bg-rose-950/60 border border-rose-800/70 rounded-xl px-3.5 py-2">
              {roomError}
            </p>
          )}

          {/* Main Game Layout */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
            {/* Playfield Column */}
            <div className="xl:col-span-7 p-3.5 sm:p-4 rounded-2xl bg-[#0f172a]/85 backdrop-blur-xl border border-white/10 text-white shadow-sm">
              <div className="flex flex-col sm:flex-row items-center sm:items-start justify-center gap-4">
                {/* Left Side: Hold + Score Stats (Desktop) */}
                <div className="flex sm:flex-col items-center sm:items-stretch gap-2.5 w-full sm:w-28 justify-between order-2 sm:order-1">
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                      Hold (C)
                    </span>
                    <MiniPiecePreview type={holdType} />
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-1 gap-2 flex-1 sm:flex-none">
                    <div className="px-2.5 py-2 rounded-xl bg-slate-900/90 border border-slate-800">
                      <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                        Score
                      </span>
                      <span className="text-sm font-extrabold font-mono text-white tabular-nums">
                        {score.toLocaleString()}
                      </span>
                    </div>
                    <div className="px-2.5 py-2 rounded-xl bg-slate-900/90 border border-slate-800">
                      <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                        Lines
                      </span>
                      <span className="text-sm font-extrabold font-mono text-emerald-300 tabular-nums">
                        {lines}
                      </span>
                    </div>
                    <div className="px-2.5 py-2 rounded-xl bg-slate-900/90 border border-slate-800">
                      <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                        {mode === 'solo' ? 'Best' : 'Level'}
                      </span>
                      <span className="text-sm font-extrabold font-mono text-amber-300 tabular-nums">
                        {mode === 'solo' ? bestScore.toLocaleString() : level}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Center Canvas + Garbage Meter */}
                <div className="relative flex items-stretch gap-2 order-1 sm:order-2">
                  {/* Garbage Indicator Bar */}
                  {mode === 'multiplayer' && (
                    <div
                      title={`Incoming garbage lines: ${incomingGarbage}`}
                      className="w-2.5 rounded-full bg-slate-900 border border-slate-800 overflow-hidden flex flex-col justify-end"
                    >
                      <div
                        className="w-full bg-rose-500 transition-all duration-150"
                        style={{ height: `${Math.min(100, (incomingGarbage / 12) * 100)}%` }}
                      />
                    </div>
                  )}

                  <div className="relative rounded-xl overflow-hidden border-2 border-slate-700 shadow-2xl bg-[#090d1a]">
                    <canvas
                      ref={canvasRef}
                      width={COLS * CELL_PX}
                      height={ROWS * CELL_PX}
                      className="block w-[230px] sm:w-[280px] h-auto"
                    />

                    {/* Attack Warning Banner */}
                    {attackNotice && (
                      <div className="absolute top-2.5 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-rose-600/95 text-white text-[11px] font-bold whitespace-nowrap shadow-md flex items-center gap-1">
                        <Flame className="w-3.5 h-3.5" />
                        <span>{attackNotice}</span>
                      </div>
                    )}

                    {/* Solo State Overlays */}
                    {mode === 'solo' && soloPhase !== 'PLAYING' && (
                      <div className="absolute inset-0 bg-slate-950/82 backdrop-blur-[2px] flex flex-col items-center justify-center p-5 text-center space-y-3">
                        {soloPhase === 'TITLE_MENU' && (
                          <>
                            <Sparkles className="w-9 h-9 text-amber-300" />
                            <h3 className="text-xl font-extrabold text-white">ONEWALL Tetris</h3>
                            <p className="text-xs text-slate-300 max-w-[200px]">
                              Clear lines to score combos. Space hard-drops, C holds, Arrow Up rotates.
                            </p>
                            <button
                              type="button"
                              onClick={() => startFreshBoard()}
                              className="min-h-[44px] px-6 rounded-xl bg-[#881337] hover:bg-[#9F1239] text-white text-sm font-bold cursor-pointer shadow-lg"
                            >
                              Start Game
                            </button>
                          </>
                        )}
                        {soloPhase === 'PAUSED' && (
                          <>
                            <Pause className="w-8 h-8 text-amber-300" />
                            <h3 className="text-lg font-extrabold text-white">Paused</h3>
                            <button
                              type="button"
                              onClick={toggleSoloPause}
                              className="min-h-[44px] px-6 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold cursor-pointer"
                            >
                              Resume
                            </button>
                          </>
                        )}
                        {soloPhase === 'GAME_OVER' && (
                          <>
                            <Trophy className="w-9 h-9 text-amber-400" />
                            <h3 className="text-xl font-extrabold text-white">Game Over</h3>
                            <div className="text-xs text-slate-300 space-y-0.5 tabular-nums">
                              <p>
                                Score: <strong className="text-white">{score.toLocaleString()}</strong>
                              </p>
                              <p>
                                Lines: <strong className="text-emerald-300">{lines}</strong> · Level{' '}
                                {level}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => startFreshBoard()}
                              className="min-h-[44px] px-6 rounded-xl bg-[#881337] hover:bg-[#9F1239] text-white text-sm font-bold cursor-pointer"
                            >
                              Play Again
                            </button>
                          </>
                        )}
                      </div>
                    )}

                    {/* Multiplayer State Overlays */}
                    {mode === 'multiplayer' && activeRoom && activeRoom.status !== 'playing' && (
                      <div className="absolute inset-0 bg-slate-950/82 backdrop-blur-[2px] flex flex-col items-center justify-center p-5 text-center space-y-3">
                        {activeRoom.status === 'countdown' ? (
                          <>
                            <p className="text-xs uppercase tracking-widest text-amber-300 font-bold">
                              Get Ready
                            </p>
                            <span className="text-6xl font-black text-white tabular-nums">
                              {activeRoom.countdownValue}
                            </span>
                          </>
                        ) : activeRoom.status === 'finished' ? (
                          <>
                            <Crown className="w-10 h-10 text-amber-400" />
                            <h3 className="text-lg font-extrabold text-white">
                              {activeRoom.winnerUserId === userId
                                ? 'Victory!'
                                : `${activeRoom.winnerName || 'Opponent'} Wins`}
                            </h3>
                            <p className="text-xs text-slate-300 tabular-nums">
                              Your score: {score.toLocaleString()} ({lines} lines)
                            </p>
                            <button
                              type="button"
                              onClick={() => sendWs({ type: 'room:rematch' })}
                              className="min-h-[42px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                            >
                              Ready for Rematch
                            </button>
                          </>
                        ) : (
                          <>
                            <Swords className="w-8 h-8 text-rose-400" />
                            <h3 className="text-base font-extrabold text-white">Battle Lobby</h3>
                            <p className="text-xs text-slate-300 max-w-[200px]">
                              {activeRoom.players.length < 2
                                ? `Share code ${activeRoom.code} so at least 1 opponent can join.`
                                : isHost
                                  ? 'Players ready! Click Start Battle above.'
                                  : 'Mark Ready and wait for host to start.'}
                            </p>
                          </>
                        )}
                      </div>
                    )}

                    {/* Multiplayer KO Overlay while match continues */}
                    {mode === 'multiplayer' &&
                      activeRoom?.status === 'playing' &&
                      myPlayer &&
                      (!myPlayer.alive || myPlayer.spectating) && (
                        <div className="absolute inset-0 bg-slate-950/80 flex flex-col items-center justify-center p-4 text-center space-y-2">
                          <ShieldAlert className="w-8 h-8 text-rose-400" />
                          <p className="text-sm font-extrabold text-white">
                            {myPlayer.spectating ? 'Spectating Match' : 'Topped Out (KO)'}
                          </p>
                          <p className="text-xs text-slate-300">
                            {myPlayer.spectating
                              ? 'You will join the next round automatically.'
                              : 'Watching remaining players finish...'}
                          </p>
                        </div>
                      )}
                  </div>
                </div>

                {/* Right Side: Next Queue & Pause */}
                <div className="flex sm:flex-col items-center sm:items-stretch gap-2.5 w-full sm:w-28 justify-between order-3">
                  <div className="space-y-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                      Next
                    </span>
                    <div className="flex sm:flex-col gap-1.5">
                      {nextQueue.slice(0, 3).map((piece, idx) => (
                        <MiniPiecePreview key={`${piece}-${idx}`} type={piece} />
                      ))}
                    </div>
                  </div>
                  {mode === 'solo' && (soloPhase === 'PLAYING' || soloPhase === 'PAUSED') && (
                    <button
                      type="button"
                      onClick={toggleSoloPause}
                      className="min-h-[40px] px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-slate-200 hover:text-white flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {soloPhase === 'PAUSED' ? (
                        <Play className="w-3.5 h-3.5" />
                      ) : (
                        <Pause className="w-3.5 h-3.5" />
                      )}
                      <span>{soloPhase === 'PAUSED' ? 'Resume' : 'Pause'}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Touch / On-Screen Arcade Controls (Works on Mobile & Desktop) */}
              <div className="mt-4 pt-3 border-t border-slate-800 space-y-2 max-w-md mx-auto">
                <div className="grid grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => movePiece(-1)}
                    aria-label="Move Left"
                    className="min-h-[48px] rounded-xl bg-slate-900 active:bg-slate-700 border border-slate-700 text-white flex items-center justify-center cursor-pointer"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={softDrop}
                    aria-label="Soft Drop"
                    className="min-h-[48px] rounded-xl bg-slate-900 active:bg-slate-700 border border-slate-700 text-white flex items-center justify-center cursor-pointer"
                  >
                    <ArrowDown className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => movePiece(1)}
                    aria-label="Move Right"
                    className="min-h-[48px] rounded-xl bg-slate-900 active:bg-slate-700 border border-slate-700 text-white flex items-center justify-center cursor-pointer"
                  >
                    <ArrowRight className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={rotatePiece}
                    aria-label="Rotate Piece"
                    className="min-h-[48px] rounded-xl bg-indigo-600/90 active:bg-indigo-500 text-white flex items-center justify-center cursor-pointer font-bold text-xs gap-1"
                  >
                    <RotateCw className="w-4 h-4" />
                    <span className="hidden sm:inline">Rotate</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={holdActivePiece}
                    className="min-h-[44px] rounded-xl bg-slate-800 active:bg-slate-700 text-slate-100 text-xs font-bold cursor-pointer"
                  >
                    Hold Piece (C)
                  </button>
                  <button
                    type="button"
                    onClick={hardDrop}
                    className="min-h-[44px] rounded-xl bg-[#881337] active:bg-[#9F1239] text-white text-xs font-bold cursor-pointer"
                  >
                    Hard Drop (Space)
                  </button>
                </div>
              </div>
            </div>

            {/* Right Panel: Opponents (Multiplayer) OR Controls & Rules (Solo) */}
            <div className="xl:col-span-5 space-y-4">
              {mode === 'multiplayer' && activeRoom ? (
                <div className="p-4 rounded-2xl bg-[#0f172a]/85 backdrop-blur-xl border border-white/10 text-white space-y-3 shadow-sm">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold flex items-center gap-2">
                      <Users className="w-4 h-4 text-rose-400" />
                      <span>Opponents ({opponents.length})</span>
                    </h3>
                    <span className="text-[11px] text-slate-400">2 lines = +1 · 4 lines = +4</span>
                  </div>

                  {opponents.length === 0 ? (
                    <div className="py-8 text-center border border-dashed border-slate-800 rounded-xl space-y-1.5">
                      <p className="text-xs font-semibold text-slate-300">Waiting for challengers</p>
                      <p className="text-[11px] text-slate-400">
                        Share code <strong className="text-amber-300 font-mono">{activeRoom.code}</strong>{' '}
                        with friends on ONEWALL.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-2 gap-2.5">
                      {opponents.map((opp) => (
                        <OpponentMiniBoard key={opp.clientId} player={opp} />
                      ))}
                    </div>
                  )}

                  {/* Player Readiness List */}
                  <div className="pt-2 border-t border-slate-800 space-y-1.5">
                    {activeRoom.players.map((p) => (
                      <div
                        key={p.clientId}
                        className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-slate-900/70"
                      >
                        <span className="font-semibold text-slate-100 truncate">
                          {p.name}
                          {p.clientId === activeRoom.hostClientId ? ' (Host)' : ''}
                          {p.clientId === myClientId ? ' · You' : ''}
                        </span>
                        <span
                          className={`text-[11px] font-bold ${
                            p.ready ? 'text-emerald-400' : 'text-slate-400'
                          }`}
                        >
                          {p.wins > 0 ? `${p.wins}W · ` : ''}
                          {p.ready ? 'Ready' : 'Not ready'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-[#0f172a]/85 backdrop-blur-xl border border-white/10 text-white space-y-3 shadow-sm">
                  <h3 className="text-sm font-bold">How to Play Tetris</h3>
                  <ul className="text-xs text-slate-300 space-y-1.5 leading-relaxed">
                    <li>• Arrow Left / Right (or A / D): Move piece horizontally</li>
                    <li>• Arrow Up (or W / X): Rotate piece with wall-kick support</li>
                    <li>• Arrow Down (or S): Soft drop (+1 pt per row)</li>
                    <li>• Spacebar: Hard drop (+2 pts per row)</li>
                    <li>• C or Shift: Hold / swap piece for strategic setups</li>
                    <li>• Switch to Multiplayer Arena anytime to battle live with garbage attacks!</li>
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
