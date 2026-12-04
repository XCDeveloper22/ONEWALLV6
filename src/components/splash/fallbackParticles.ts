export interface FallbackParticleController {
  setProgress: (elapsedSec: number) => void;
  resize: () => void;
  dispose: () => void;
}

interface DustParticle {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  phase: number;
  isRed: boolean;
}

interface SparkParticle {
  angle: number;
  radiusOffset: number;
  speed: number;
  size: number;
  isWhite: boolean;
  phase: number;
}

export function mountFallbackParticles(
  canvas: HTMLCanvasElement,
  reducedMotion: boolean,
): FallbackParticleController {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      setProgress: () => {},
      resize: () => {},
      dispose: () => {},
    };
  }

  let width = canvas.clientWidth || window.innerWidth;
  let height = canvas.clientHeight || window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  const dustCount = 64;
  const sparkCount = 86;

  const dust: DustParticle[] = Array.from({ length: dustCount }, (_, i) => ({
    x: Math.random(),
    y: Math.random(),
    r: 0.9 + Math.random() * 1.9,
    vy: 0.018 + Math.random() * 0.032,
    vx: (Math.random() - 0.5) * 0.012,
    phase: (i / dustCount) * Math.PI * 2,
    isRed: i % 4 === 0,
  }));

  const sparks: SparkParticle[] = Array.from({ length: sparkCount }, (_, i) => ({
    angle: (i / sparkCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.2,
    radiusOffset: 0.88 + Math.random() * 0.24,
    speed: 0.45 + Math.random() * 1.1,
    size: 1.1 + Math.random() * 2.2,
    isWhite: i % 3 === 0,
    phase: Math.random() * Math.PI * 2,
  }));

  let currentTimeSec = 0;
  let rafId = 0;
  let disposed = false;

  const resize = () => {
    width = canvas.clientWidth || window.innerWidth;
    height = canvas.clientHeight || window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(width * dpr));
    canvas.height = Math.max(1, Math.floor(height * dpr));
  };

  resize();

  const renderFrame = () => {
    if (disposed) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const t = currentTimeSec;
    const isMobile = width < 640;
    const cx = width * 0.5;
    const cy = height * 0.5;
    const orbitRx = isMobile ? Math.min(width * 0.4, 165) : 290;
    const orbitRy = isMobile ? 54 : 78;

    // 1. Studio Dust Motes (visible 0.05s -> 2.85s)
    const dustAlpha =
      Math.min(1, Math.max(0, (t - 0.05) / 0.55)) *
      Math.min(1, Math.max(0, (2.95 - t) / 0.35));

    if (dustAlpha > 0.01) {
      for (let i = 0; i < dust.length; i += 1) {
        const p = dust[i];
        const motionFactor = reducedMotion ? 0 : t;
        const px = ((p.x + p.vx * motionFactor + Math.sin(motionFactor * 1.4 + p.phase) * 0.012) % 1 + 1) % 1;
        const py = ((p.y - p.vy * motionFactor) % 1 + 1) % 1;
        const twinkle = reducedMotion ? 0.55 : 0.35 + 0.65 * Math.abs(Math.sin(t * 2.4 + p.phase));

        const sx = px * width;
        const sy = py * height;

        ctx.beginPath();
        ctx.arc(sx, sy, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.isRed
          ? `rgba(229, 9, 20, ${0.55 * dustAlpha * twinkle})`
          : `rgba(217, 217, 217, ${0.5 * dustAlpha * twinkle})`;
        ctx.fill();
      }
    }

    // 2. Orbital Energy Sparks sweeping around ONEWALL text (0.95s -> 2.75s)
    if (!reducedMotion && t >= 0.95 && t <= 2.85) {
      const sparkProgress = Math.min(1, Math.max(0, (t - 0.95) / 1.4));
      const sparkFadeIn = Math.min(1, (t - 0.95) / 0.22);
      const sparkFadeOut = Math.min(1, Math.max(0, (2.75 - t) / 0.35));
      const masterSparkAlpha = sparkFadeIn * sparkFadeOut;

      if (masterSparkAlpha > 0.01) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';

        for (let i = 0; i < sparks.length; i += 1) {
          const s = sparks[i];
          const orbitAngle = s.angle + (t - 0.95) * (1.7 + s.speed * 0.65);
          const radialGrow = 1 + sparkProgress * sparkProgress * 0.42 * s.speed;
          const sx = cx + Math.cos(orbitAngle) * orbitRx * s.radiusOffset * radialGrow;
          const sy = cy + Math.sin(orbitAngle) * orbitRy * s.radiusOffset * radialGrow;

          const tailAngle = orbitAngle - 0.14;
          const tx = cx + Math.cos(tailAngle) * orbitRx * s.radiusOffset * radialGrow * 0.96;
          const ty = cy + Math.sin(tailAngle) * orbitRy * s.radiusOffset * radialGrow * 0.96;

          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.lineTo(sx, sy);
          ctx.strokeStyle = s.isWhite
            ? `rgba(255, 255, 255, ${0.85 * masterSparkAlpha})`
            : `rgba(229, 9, 20, ${0.95 * masterSparkAlpha})`;
          ctx.lineWidth = s.size;
          ctx.lineCap = 'round';
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(sx, sy, s.size * 0.75, 0, Math.PI * 2);
          ctx.fillStyle = s.isWhite
            ? `rgba(255, 255, 255, ${0.95 * masterSparkAlpha})`
            : `rgba(255, 70, 82, ${0.95 * masterSparkAlpha})`;
          ctx.fill();
        }

        ctx.restore();
      }
    }

    rafId = requestAnimationFrame(renderFrame);
  };

  rafId = requestAnimationFrame(renderFrame);

  return {
    setProgress: (elapsedSec: number) => {
      currentTimeSec = elapsedSec;
    },
    resize,
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(rafId);
    },
  };
}
