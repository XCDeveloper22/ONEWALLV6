import {
  ArrowDown,
  ArrowUp,
  Coins,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { gameAudio } from '../../lib/gameAudio';

const LOGICAL_WIDTH = 760;
const LOGICAL_HEIGHT = 320;
const GROUND_Y = 266;
const STICKMAN_X = 118;
const GRAVITY = 2150;
const JUMP_VELOCITY = -730;
const DOUBLE_JUMP_VELOCITY = -640;

type GamePhase = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';
type ObstacleKind = 'hurdle' | 'crate' | 'spikes' | 'drone';

interface Obstacle {
  id: number;
  kind: ObstacleKind;
  x: number;
  y: number;
  w: number;
  h: number;
  bobPhase: number;
}

interface CollectibleCoin {
  id: number;
  x: number;
  y: number;
  radius: number;
  collected: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface StickmanRunnerGameProps {
  userId: string;
  initialBestScore?: number;
  onScoreSubmitted?: (game: 'stickman_run', score: number, meta: string) => void;
}

export function StickmanRunnerGame({
  userId,
  initialBestScore = 0,
  onScoreSubmitted,
}: StickmanRunnerGameProps) {
  const [phase, setPhase] = useState<GamePhase>('TITLE_MENU');
  const [muted, setMuted] = useState(() => gameAudio.isMuted());
  const [distanceMeters, setDistanceMeters] = useState(0);
  const [coinCount, setCoinCount] = useState(0);
  const [totalScore, setTotalScore] = useState(0);
  const [bestScore, setBestScore] = useState(() => {
    if (typeof window === 'undefined') return initialBestScore;
    try {
      const saved = Number(window.localStorage.getItem(`onewall_stickman_best_${userId}`) || 0);
      return Math.max(initialBestScore, saved);
    } catch {
      return initialBestScore;
    }
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const phaseRef = useRef<GamePhase>('TITLE_MENU');

  // Mutable simulation state
  const simRef = useRef({
    playerY: GROUND_Y,
    vy: 0,
    jumpsUsed: 0,
    isSliding: false,
    slideTimerSec: 0,
    runCycle: 0,
    flipAngle: 0,
    speed: 350,
    distancePx: 0,
    coins: 0,
    nextMilestone: 250,
    spawnCooldownSec: 0.7,
    nextEntityId: 1,
    obstacles: [] as Obstacle[],
    coinItems: [] as CollectibleCoin[],
    particles: [] as Particle[],
    scarfPoints: Array.from({ length: 6 }, (_, idx) => ({
      x: STICKMAN_X - idx * 7,
      y: GROUND_Y - 46,
    })),
    lastFrameMs: 0,
  });

  const persistBest = useCallback(
    (finalScore: number, meters: number) => {
      setBestScore((prev) => {
        const updated = Math.max(prev, finalScore);
        try {
          window.localStorage.setItem(`onewall_stickman_best_${userId}`, String(updated));
        } catch {
          // Ignore storage errors
        }
        return updated;
      });
      onScoreSubmitted?.('stickman_run', finalScore, `${meters}m`);
    },
    [onScoreSubmitted, userId],
  );

  const spawnDust = (x: number, y: number, count: number, color = '#e2e8f0') => {
    for (let i = 0; i < count; i += 1) {
      simRef.current.particles.push({
        x,
        y,
        vx: -80 - Math.random() * 140,
        vy: -30 - Math.random() * 110,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.55,
        color,
        size: 2 + Math.random() * 2.5,
      });
    }
  };

  const startRun = useCallback(() => {
    const s = simRef.current;
    s.playerY = GROUND_Y;
    s.vy = 0;
    s.jumpsUsed = 0;
    s.isSliding = false;
    s.slideTimerSec = 0;
    s.runCycle = 0;
    s.flipAngle = 0;
    s.speed = 360;
    s.distancePx = 0;
    s.coins = 0;
    s.nextMilestone = 250;
    s.spawnCooldownSec = 0.8;
    s.obstacles = [];
    s.coinItems = [];
    s.particles = [];
    s.lastFrameMs = performance.now();

    phaseRef.current = 'PLAYING';
    setPhase('PLAYING');
    setDistanceMeters(0);
    setCoinCount(0);
    setTotalScore(0);
  }, []);

  const triggerJump = useCallback(() => {
    if (phaseRef.current === 'TITLE_MENU' || phaseRef.current === 'GAME_OVER') {
      startRun();
      return;
    }
    if (phaseRef.current !== 'PLAYING') return;
    const s = simRef.current;
    if (s.jumpsUsed < 2) {
      const isDouble = s.jumpsUsed === 1;
      s.vy = isDouble ? DOUBLE_JUMP_VELOCITY : JUMP_VELOCITY;
      s.jumpsUsed += 1;
      s.isSliding = false;
      s.slideTimerSec = 0;
      if (isDouble) {
        s.flipAngle = 0.01;
      }
      spawnDust(STICKMAN_X, s.playerY, isDouble ? 10 : 6, isDouble ? '#fb7185' : '#cbd5e1');
      gameAudio.playRunnerJump(isDouble);
    }
  }, [startRun]);

  const triggerSlide = useCallback((active: boolean) => {
    if (phaseRef.current !== 'PLAYING') return;
    const s = simRef.current;
    if (active) {
      if (s.playerY < GROUND_Y - 2) {
        // Fast-fall slam into slide!
        s.vy = Math.max(s.vy, 720);
      }
      if (!s.isSliding) {
        gameAudio.playRunnerSlide();
      }
      s.isSliding = true;
      s.slideTimerSec = 0.58;
    } else {
      s.isSliding = false;
      s.slideTimerSec = 0;
    }
  }, []);

  const togglePause = useCallback(() => {
    if (phaseRef.current === 'PLAYING') {
      phaseRef.current = 'PAUSED';
      setPhase('PAUSED');
    } else if (phaseRef.current === 'PAUSED') {
      simRef.current.lastFrameMs = performance.now();
      phaseRef.current = 'PLAYING';
      setPhase('PLAYING');
    }
  }, []);

  // Keyboard controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        triggerJump();
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        triggerSlide(true);
      } else if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
        e.preventDefault();
        togglePause();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        triggerSlide(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [togglePause, triggerJump, triggerSlide]);

  // Simulation & Canvas Render Loop
  useEffect(() => {
    const drawStickman = (ctx: CanvasRenderingContext2D) => {
      const s = simRef.current;
      const onGround = s.playerY >= GROUND_Y - 1;
      const cycle = s.runCycle;

      ctx.save();
      ctx.translate(STICKMAN_X, s.playerY);
      if (s.flipAngle > 0) {
        ctx.translate(0, -26);
        ctx.rotate(s.flipAngle);
        ctx.translate(0, 26);
      }

      ctx.strokeStyle = '#ffffff';
      ctx.fillStyle = '#ffffff';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 4;

      if (s.isSliding && onGround) {
        // Low aerodynamic baseball/parkour slide pose
        // Head
        ctx.beginPath();
        ctx.arc(-8, -20, 7, 0, Math.PI * 2);
        ctx.fill();
        // Torso leaning back
        ctx.beginPath();
        ctx.moveTo(-6, -14);
        ctx.lineTo(10, -8);
        ctx.stroke();
        // Extended front leg
        ctx.beginPath();
        ctx.moveTo(10, -8);
        ctx.lineTo(28, -5);
        ctx.stroke();
        // Bent trailing leg
        ctx.beginPath();
        ctx.moveTo(10, -8);
        ctx.lineTo(-2, -3);
        ctx.stroke();
        // Trailing arm
        ctx.beginPath();
        ctx.moveTo(-2, -13);
        ctx.lineTo(-16, -7);
        ctx.stroke();
      } else {
        const legSwing = onGround ? Math.sin(cycle) * 15 : 8;
        const oppLegSwing = onGround ? Math.sin(cycle + Math.PI) * 15 : -10;
        const armSwing = onGround ? Math.sin(cycle + Math.PI) * 13 : -14;
        const oppArmSwing = onGround ? Math.sin(cycle) * 13 : 12;
        const bounce = onGround ? Math.abs(Math.cos(cycle)) * 3 : 0;

        // Head
        ctx.beginPath();
        ctx.arc(4, -49 - bounce, 7.5, 0, Math.PI * 2);
        ctx.fill();

        // Crimson headband
        ctx.strokeStyle = '#f43f5e';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-4, -52 - bounce);
        ctx.lineTo(12, -51 - bounce);
        ctx.stroke();

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 4;

        // Torso
        ctx.beginPath();
        ctx.moveTo(3, -41 - bounce);
        ctx.lineTo(-1, -21 - bounce);
        ctx.stroke();

        // Back Leg
        ctx.beginPath();
        ctx.moveTo(-1, -21 - bounce);
        ctx.lineTo(-1 + oppLegSwing * 0.55, -10 - bounce * 0.4);
        ctx.lineTo(-1 + oppLegSwing, onGround ? -2 : -6);
        ctx.stroke();

        // Front Leg
        ctx.beginPath();
        ctx.moveTo(-1, -21 - bounce);
        ctx.lineTo(-1 + legSwing * 0.55, -10 - bounce * 0.4);
        ctx.lineTo(-1 + legSwing, onGround ? -2 : -8);
        ctx.stroke();

        // Arms
        ctx.beginPath();
        ctx.moveTo(2, -37 - bounce);
        ctx.lineTo(2 + oppArmSwing * 0.6, -27 - bounce);
        ctx.lineTo(2 + oppArmSwing, -21 - bounce);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(2, -37 - bounce);
        ctx.lineTo(2 + armSwing * 0.6, -27 - bounce);
        ctx.lineTo(2 + armSwing, -21 - bounce);
        ctx.stroke();
      }

      ctx.restore();

      // Trailing crimson scarf ribbon
      ctx.save();
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      const pts = s.scarfPoints;
      if (pts.length > 0) {
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i += 1) {
          ctx.lineTo(pts[i].x, pts[i].y);
        }
      }
      ctx.stroke();
      ctx.restore();
    };

    const spawnObstacleAndCoins = () => {
      const s = simRef.current;
      const roll = Math.random();
      const id = (s.nextEntityId += 1);
      const startX = LOGICAL_WIDTH + 40;

      if (roll < 0.3) {
        // Low hurdle
        s.obstacles.push({
          id,
          kind: 'hurdle',
          x: startX,
          y: GROUND_Y - 36,
          w: 22,
          h: 36,
          bobPhase: 0,
        });
        s.coinItems.push({ id: id * 10 + 1, x: startX + 11, y: GROUND_Y - 82, radius: 9, collected: false });
      } else if (roll < 0.56) {
        // Tall crate
        s.obstacles.push({
          id,
          kind: 'crate',
          x: startX,
          y: GROUND_Y - 50,
          w: 36,
          h: 50,
          bobPhase: 0,
        });
        s.coinItems.push({ id: id * 10 + 1, x: startX + 18, y: GROUND_Y - 98, radius: 9, collected: false });
      } else if (roll < 0.78) {
        // Low-flying drone requiring duck/slide!
        s.obstacles.push({
          id,
          kind: 'drone',
          x: startX,
          y: GROUND_Y - 68,
          w: 42,
          h: 24,
          bobPhase: Math.random() * Math.PI * 2,
        });
        s.coinItems.push({ id: id * 10 + 1, x: startX + 21, y: GROUND_Y - 18, radius: 9, collected: false });
      } else {
        // Ground spike strip
        s.obstacles.push({
          id,
          kind: 'spikes',
          x: startX,
          y: GROUND_Y - 22,
          w: 44,
          h: 22,
          bobPhase: 0,
        });
        s.coinItems.push({ id: id * 10 + 1, x: startX + 22, y: GROUND_Y - 72, radius: 9, collected: false });
      }

      const minGap = Math.max(0.75, 1.35 - (s.speed - 360) / 850);
      s.spawnCooldownSec = minGap + Math.random() * 0.55;
    };

    const frame = (now: number) => {
      const s = simRef.current;
      if (!s.lastFrameMs) s.lastFrameMs = now;
      const dt = Math.min(0.05, (now - s.lastFrameMs) / 1000);
      s.lastFrameMs = now;

      if (phaseRef.current === 'PLAYING') {
        // Speed ramp
        s.speed = Math.min(760, 360 + s.distancePx / 42);
        s.distancePx += s.speed * dt;
        const meters = Math.floor(s.distancePx / 18);
        setDistanceMeters(meters);
        const computedScore = meters + s.coins * 15;
        setTotalScore(computedScore);

        if (meters >= s.nextMilestone) {
          s.nextMilestone += 250;
          gameAudio.playRunnerMilestone();
        }

        // Slide timer
        if (s.isSliding) {
          s.slideTimerSec -= dt;
          if (s.slideTimerSec <= 0) {
            s.isSliding = false;
          } else if (s.playerY >= GROUND_Y - 2 && Math.random() < 0.4) {
            spawnDust(STICKMAN_X - 8, GROUND_Y - 2, 1, '#94a3b8');
          }
        }

        // Gravity & Jump physics
        s.vy += GRAVITY * dt;
        s.playerY += s.vy * dt;
        if (s.playerY >= GROUND_Y) {
          s.playerY = GROUND_Y;
          s.vy = 0;
          s.jumpsUsed = 0;
          s.flipAngle = 0;
        } else if (s.flipAngle > 0) {
          s.flipAngle += dt * 14;
          if (s.flipAngle >= Math.PI * 2) s.flipAngle = 0;
        }

        s.runCycle += dt * (s.speed / 28);

        // Scarf trail update
        const anchorX = s.isSliding ? STICKMAN_X - 6 : STICKMAN_X + 2;
        const anchorY = s.isSliding ? s.playerY - 19 : s.playerY - 46;
        s.scarfPoints[0] = { x: anchorX, y: anchorY };
        for (let i = 1; i < s.scarfPoints.length; i += 1) {
          const prev = s.scarfPoints[i - 1];
          const cur = s.scarfPoints[i];
          cur.x += (prev.x - 9 - cur.x) * Math.min(1, dt * 18);
          cur.y += (prev.y + Math.sin(now / 70 + i) * 2.4 - cur.y) * Math.min(1, dt * 16);
        }

        // Spawn obstacles
        s.spawnCooldownSec -= dt;
        if (s.spawnCooldownSec <= 0) {
          spawnObstacleAndCoins();
        }

        // Player hitbox (forgiving arcade padding)
        const playerTop = s.isSliding ? s.playerY - 24 : s.playerY - 52;
        const playerBox = {
          x: STICKMAN_X - 9,
          y: playerTop,
          w: s.isSliding ? 26 : 18,
          h: s.playerY - playerTop - 2,
        };

        // Move & collide obstacles
        const nextObstacles: Obstacle[] = [];
        let collided = false;
        for (const ob of s.obstacles) {
          ob.x -= s.speed * dt;
          if (ob.kind === 'drone') {
            ob.bobPhase += dt * 6;
          }
          const obY = ob.kind === 'drone' ? ob.y + Math.sin(ob.bobPhase) * 4 : ob.y;
          if (
            playerBox.x < ob.x + ob.w - 4 &&
            playerBox.x + playerBox.w > ob.x + 4 &&
            playerBox.y < obY + ob.h - 4 &&
            playerBox.y + playerBox.h > obY + 4
          ) {
            collided = true;
          }
          if (ob.x + ob.w > -40) {
            nextObstacles.push(ob);
          }
        }
        s.obstacles = nextObstacles;

        // Move & collect coins
        const nextCoins: CollectibleCoin[] = [];
        for (const c of s.coinItems) {
          c.x -= s.speed * dt;
          if (!c.collected) {
            const dx = STICKMAN_X - c.x;
            const dy = (playerBox.y + playerBox.h / 2) - c.y;
            if (dx * dx + dy * dy <= (c.radius + 18) * (c.radius + 18)) {
              c.collected = true;
              s.coins += 1;
              setCoinCount(s.coins);
              spawnDust(c.x, c.y, 8, '#fbbf24');
              gameAudio.playRunnerCoin();
            }
          }
          if (!c.collected && c.x + c.radius > -20) {
            nextCoins.push(c);
          }
        }
        s.coinItems = nextCoins;

        // Particles
        const nextParticles: Particle[] = [];
        for (const pt of s.particles) {
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.vy += 320 * dt;
          pt.life -= dt;
          if (pt.life > 0) nextParticles.push(pt);
        }
        s.particles = nextParticles;

        if (collided) {
          phaseRef.current = 'GAME_OVER';
          setPhase('GAME_OVER');
          gameAudio.playRunnerHit();
          spawnDust(STICKMAN_X, s.playerY - 22, 16, '#fb7185');
          persistBest(computedScore, meters);
        }
      }

      // Draw scene
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const cycleProgress = ((s.distancePx / 18) % 800) / 800;
          const isNight = cycleProgress > 0.55;
          const skyGrad = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
          if (isNight) {
            skyGrad.addColorStop(0, '#090d1f');
            skyGrad.addColorStop(1, '#3b0a24');
          } else {
            skyGrad.addColorStop(0, '#0f172a');
            skyGrad.addColorStop(1, '#4c0519');
          }
          ctx.fillStyle = skyGrad;
          ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

          // Parallax city skyline silhouettes
          const cityOffset = (s.distancePx * 0.2) % 160;
          ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
          for (let bx = -cityOffset; bx < LOGICAL_WIDTH + 160; bx += 80) {
            const bh = 42 + ((Math.floor((bx + cityOffset) / 80) * 37) % 68);
            ctx.fillRect(bx, GROUND_Y - bh, 56, bh);
          }

          // Track & scrolling dashes
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(0, GROUND_Y, LOGICAL_WIDTH, LOGICAL_HEIGHT - GROUND_Y);
          ctx.strokeStyle = '#fb7185';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(0, GROUND_Y);
          ctx.lineTo(LOGICAL_WIDTH, GROUND_Y);
          ctx.stroke();

          const dashOffset = s.distancePx % 64;
          ctx.fillStyle = 'rgba(255,255,255,0.16)';
          for (let dx = -dashOffset; dx < LOGICAL_WIDTH; dx += 64) {
            ctx.fillRect(dx, GROUND_Y + 14, 28, 3);
          }

          // Draw coins
          for (const c of s.coinItems) {
            ctx.save();
            ctx.fillStyle = '#fbbf24';
            ctx.beginPath();
            ctx.arc(c.x, c.y, c.radius, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#fef08a';
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.restore();
          }

          // Draw obstacles
          for (const ob of s.obstacles) {
            const obY = ob.kind === 'drone' ? ob.y + Math.sin(ob.bobPhase) * 4 : ob.y;
            if (ob.kind === 'hurdle') {
              ctx.fillStyle = '#fb7185';
              ctx.fillRect(ob.x, obY, ob.w, ob.h);
              ctx.fillStyle = '#fff1f2';
              ctx.fillRect(ob.x + 2, obY + 4, ob.w - 4, 6);
            } else if (ob.kind === 'crate') {
              ctx.fillStyle = '#ea580c';
              ctx.fillRect(ob.x, obY, ob.w, ob.h);
              ctx.strokeStyle = '#fed7aa';
              ctx.lineWidth = 2;
              ctx.strokeRect(ob.x + 1, obY + 1, ob.w - 2, ob.h - 2);
            } else if (ob.kind === 'spikes') {
              ctx.fillStyle = '#f43f5e';
              const spikeCount = 3;
              const sw = ob.w / spikeCount;
              for (let i = 0; i < spikeCount; i += 1) {
                ctx.beginPath();
                ctx.moveTo(ob.x + i * sw, GROUND_Y);
                ctx.lineTo(ob.x + i * sw + sw / 2, obY);
                ctx.lineTo(ob.x + (i + 1) * sw, GROUND_Y);
                ctx.closePath();
                ctx.fill();
              }
            } else if (ob.kind === 'drone') {
              ctx.fillStyle = '#38bdf8';
              ctx.beginPath();
              ctx.roundRect(ob.x, obY + 4, ob.w, ob.h - 4, 8);
              ctx.fill();
              ctx.fillStyle = '#f43f5e';
              ctx.beginPath();
              ctx.arc(ob.x + 10, obY + 14, 3.5, 0, Math.PI * 2);
              ctx.fill();
            }
          }

          // Particles
          for (const pt of s.particles) {
            ctx.save();
            ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
            ctx.fillStyle = pt.color;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          drawStickman(ctx);
        }
      }

      rafRef.current = window.requestAnimationFrame(frame);
    };

    rafRef.current = window.requestAnimationFrame(frame);
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, [persistBest]);

  const handleToggleMute = () => {
    const next = !muted;
    gameAudio.setMuted(next);
    setMuted(next);
  };

  return (
    <div className="space-y-4">
      {/* Top Score & Controls Strip */}
      <div className="p-3.5 rounded-2xl bg-[#0f172a] border border-slate-800 text-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 sm:gap-5">
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-400 block">Score</span>
            <span className="text-lg font-extrabold font-mono text-white tabular-nums">
              {totalScore.toLocaleString()}
            </span>
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
              Distance
            </span>
            <span className="text-lg font-extrabold font-mono text-emerald-300 tabular-nums">
              {distanceMeters}m
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Coins className="w-4 h-4 text-amber-400" aria-hidden="true" />
            <span className="text-base font-extrabold font-mono text-amber-300 tabular-nums">
              {coinCount}
            </span>
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-400 block">Best</span>
            <span className="text-base font-extrabold font-mono text-rose-300 tabular-nums">
              {bestScore.toLocaleString()}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {(phase === 'PLAYING' || phase === 'PAUSED') && (
            <button
              type="button"
              onClick={togglePause}
              className="min-h-[38px] px-3 rounded-xl bg-slate-900 border border-slate-700 text-xs font-bold text-slate-200 hover:text-white flex items-center gap-1.5 cursor-pointer"
            >
              {phase === 'PAUSED' ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              <span>{phase === 'PAUSED' ? 'Resume' : 'Pause'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={muted ? 'Unmute game sounds' : 'Mute game sounds'}
            className="min-h-[38px] min-w-[38px] px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-slate-200 hover:text-white flex items-center justify-center gap-1.5 text-xs font-semibold cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            <span className="hidden sm:inline">{muted ? 'Muted' : 'SFX On'}</span>
          </button>
        </div>
      </div>

      {/* Main Runner Stage */}
      <div className="relative rounded-2xl overflow-hidden border-2 border-slate-800 bg-[#090d1f] shadow-xl">
        <canvas
          ref={canvasRef}
          width={LOGICAL_WIDTH}
          height={LOGICAL_HEIGHT}
          onClick={triggerJump}
          className="block w-full h-auto cursor-pointer select-none touch-manipulation"
        />

        {phase !== 'PLAYING' && (
          <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-[2px] flex flex-col items-center justify-center p-5 text-center space-y-3">
            {phase === 'TITLE_MENU' && (
              <>
                <Sparkles className="w-9 h-9 text-rose-400" />
                <h3 className="text-xl sm:text-2xl font-extrabold text-white">Stickman Running</h3>
                <p className="text-xs sm:text-sm text-slate-300 max-w-sm">
                  Tap or press <strong className="text-white">Space / Up</strong> to Jump &amp; Double-Jump.
                  Hold <strong className="text-white">Down</strong> to slide under drones!
                </p>
                <button
                  type="button"
                  onClick={startRun}
                  className="min-h-[44px] px-6 rounded-xl bg-[#881337] hover:bg-[#9F1239] text-white text-sm font-bold cursor-pointer shadow-lg"
                >
                  Start Running
                </button>
              </>
            )}

            {phase === 'PAUSED' && (
              <>
                <Pause className="w-8 h-8 text-amber-300" />
                <h3 className="text-lg font-extrabold text-white">Run Paused</h3>
                <button
                  type="button"
                  onClick={togglePause}
                  className="min-h-[44px] px-6 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold cursor-pointer"
                >
                  Resume Run
                </button>
              </>
            )}

            {phase === 'GAME_OVER' && (
              <>
                <Trophy className="w-9 h-9 text-amber-400" />
                <h3 className="text-xl font-extrabold text-white">Wiped Out!</h3>
                <p className="text-xs sm:text-sm text-slate-300 tabular-nums">
                  Score <strong className="text-white">{totalScore.toLocaleString()}</strong> ·{' '}
                  {distanceMeters}m · {coinCount} coins
                </p>
                <button
                  type="button"
                  onClick={startRun}
                  className="min-h-[44px] px-6 rounded-xl bg-[#881337] hover:bg-[#9F1239] text-white text-sm font-bold flex items-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Run Again</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Tactile Arcade Touch Buttons (Mobile + Desktop) */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onPointerDown={() => triggerSlide(true)}
          onPointerUp={() => triggerSlide(false)}
          onPointerLeave={() => triggerSlide(false)}
          onPointerCancel={() => triggerSlide(false)}
          className="min-h-[54px] rounded-2xl bg-[#0f172a] active:bg-slate-800 border border-slate-700 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer select-none touch-manipulation"
        >
          <ArrowDown className="w-5 h-5 text-sky-400" />
          <span>Slide / Duck</span>
        </button>
        <button
          type="button"
          onPointerDown={triggerJump}
          className="min-h-[54px] rounded-2xl bg-[#881337] active:bg-[#9F1239] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer select-none touch-manipulation shadow-md"
        >
          <ArrowUp className="w-5 h-5" />
          <span>Jump / 2× Jump</span>
        </button>
      </div>
    </div>
  );
}
