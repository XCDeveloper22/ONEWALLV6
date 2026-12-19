import { motion, useReducedMotion } from 'motion/react';

export type AiLogoMood = 'idle' | 'thinking' | 'talking';
export type AiLogoSize = 'xs' | 'sm' | 'md' | 'lg';

interface OnewallAiLogoProps {
  mood?: AiLogoMood;
  size?: AiLogoSize;
  interactive?: boolean;
  className?: string;
  ariaLabel?: string;
}

const SIZE_MAP: Record<AiLogoSize, { outer: string; imgScale: string; ringInset: string }> = {
  xs: { outer: 'w-7 h-7', imgScale: 'scale-[1.24]', ringInset: 'inset-[1.5px]' },
  sm: { outer: 'w-10 h-10', imgScale: 'scale-[1.24]', ringInset: 'inset-[2px]' },
  md: { outer: 'w-14 h-14', imgScale: 'scale-[1.24]', ringInset: 'inset-[2px]' },
  lg: { outer: 'w-[108px] h-[108px] sm:w-[120px] sm:h-[120px]', imgScale: 'scale-[1.24]', ringInset: 'inset-[2.5px]' },
};

export function OnewallAiLogo({
  mood = 'idle',
  size = 'md',
  interactive = false,
  className = '',
  ariaLabel = 'ONEWALL AI logo',
}: OnewallAiLogoProps) {
  const prefersReduced = useReducedMotion();
  const cfg = SIZE_MAP[size];
  const isThinking = mood === 'thinking';
  const isTalking = mood === 'talking';
  const isActive = isThinking || isTalking;

  return (
    <motion.div
      role="img"
      aria-label={ariaLabel}
      initial={false}
      whileHover={interactive && !prefersReduced ? { scale: 1.05 } : undefined}
      animate={
        prefersReduced
          ? undefined
          : isTalking
            ? { scale: [1, 1.045, 1] }
            : isThinking
              ? { scale: [1, 1.025, 1] }
              : interactive
                ? { y: [0, -3.5, 0] }
                : undefined
      }
      transition={
        isTalking
          ? { duration: 1.35, repeat: Infinity, ease: 'easeInOut' }
          : isThinking
            ? { duration: 1.9, repeat: Infinity, ease: 'easeInOut' }
            : interactive
              ? { duration: 4.2, repeat: Infinity, ease: 'easeInOut' }
              : { duration: 0.25 }
      }
      className={`relative inline-flex items-center justify-center rounded-full shrink-0 select-none ${cfg.outer} ${
        size === 'lg'
          ? 'shadow-[0_14px_38px_-10px_rgba(136,19,55,0.48),0_4px_12px_rgba(0,0,0,0.22)]'
          : 'shadow-[0_3px_10px_-2px_rgba(136,19,55,0.35)]'
      } ${className}`}
    >
      {/* Subtle metallic / animated conic rim halo when thinking or talking */}
      {isActive && !prefersReduced ? (
        <motion.span
          aria-hidden="true"
          animate={{ rotate: 360 }}
          transition={{
            duration: isThinking ? 2.4 : 4.5,
            repeat: Infinity,
            ease: 'linear',
          }}
          className="absolute inset-0 rounded-full bg-[conic-gradient(from_0deg,#881337_0%,#f43f5e_30%,#ffe4e6_50%,#e11d48_72%,#881337_100%)] opacity-95"
        />
      ) : (
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-full bg-gradient-to-br from-rose-200/70 via-[#881337]/60 to-[#2b0713]/85 dark:from-rose-200/45 dark:via-rose-500/40 dark:to-black/70"
        />
      )}

      {/* Inner full-bleed circular crop of the sculptural ONEWALL AI emblem */}
      <div
        className={`relative overflow-hidden rounded-full bg-[#12060B] w-full h-full ${cfg.ringInset}`}
        style={{
          width: `calc(100% - ${size === 'lg' ? '5px' : size === 'xs' ? '3px' : '4px'})`,
          height: `calc(100% - ${size === 'lg' ? '5px' : size === 'xs' ? '3px' : '4px'})`,
        }}
      >
        <motion.img
          src="/onewall-ai-logo.jpg"
          alt=""
          draggable={false}
          animate={
            prefersReduced
              ? undefined
              : isThinking
                ? { rotate: [0, 360] }
                : isTalking
                  ? { rotate: [-4, 4, -4] }
                  : { rotate: 0 }
          }
          transition={
            isThinking
              ? { duration: 10, repeat: Infinity, ease: 'linear' }
              : isTalking
                ? { duration: 2.2, repeat: Infinity, ease: 'easeInOut' }
                : { duration: 0.45, ease: 'easeOut' }
          }
          className={`w-full h-full object-cover ${cfg.imgScale} pointer-events-none`}
        />
      </div>
    </motion.div>
  );
}
