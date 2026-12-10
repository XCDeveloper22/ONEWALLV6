import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';

interface SplashScreenProps {
  onComplete: () => void;
}

const SPLASH_DURATION_MS = 3000;

const WORDMARK_LETTERS: ReadonlyArray<{ char: string; isAccent: boolean }> = [
  { char: 'O', isAccent: false },
  { char: 'N', isAccent: false },
  { char: 'E', isAccent: false },
  { char: 'W', isAccent: true },
  { char: 'A', isAccent: true },
  { char: 'L', isAccent: true },
  { char: 'L', isAccent: true },
];

export function SplashScreen({ onComplete }: SplashScreenProps) {
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const completedRef = useRef(false);

  const [prefersReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (completedRef.current) return;
      completedRef.current = true;
      onCompleteRef.current();
    }, SPLASH_DURATION_MS);

    return () => window.clearTimeout(timer);
  }, []);

  return (
    <motion.div
      role="status"
      aria-label="ONEWALL"
      initial={{ opacity: 1 }}
      animate={{ opacity: [1, 1, 0] }}
      transition={{
        duration: SPLASH_DURATION_MS / 1000,
        times: [0, 0.88, 1],
        ease: 'easeInOut',
      }}
      className="fixed inset-0 h-[100dvh] z-50 bg-[#050505] flex items-center justify-center overflow-hidden select-none"
    >
      {/* Subtle ambient glow behind the wordmark */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute w-60 h-32 sm:w-80 sm:h-40 md:w-[28rem] md:h-48 rounded-full bg-[#E50914]/18 blur-3xl"
      />

      {/* Text-only ONEWALL Writing Animation */}
      <div className="relative flex flex-col items-center justify-center px-6">
        <div
          aria-hidden="true"
          className="relative inline-flex items-baseline font-serif italic font-bold tracking-[0.14em] sm:tracking-[0.18em] text-4xl sm:text-6xl md:text-7xl lg:text-8xl leading-none"
        >
          {WORDMARK_LETTERS.map((item, idx) => {
            const startDelay = 0.16 + idx * 0.19;
            const letterDuration = 0.24;
            const isLast = idx === WORDMARK_LETTERS.length - 1;
            const colorClass = item.isAccent ? 'text-[#E50914]' : 'text-[#F3F4F6]';

            if (prefersReducedMotion) {
              return (
                <motion.span
                  key={idx}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.45, delay: idx * 0.04 }}
                  className={colorClass}
                >
                  {item.char}
                </motion.span>
              );
            }

            return (
              <span key={idx} className="relative inline-block">
                {/* Layout reservation keeps word centered without horizontal shifting */}
                <span className="opacity-0 pointer-events-none">{item.char}</span>

                {/* Handwritten stroke-reveal pass */}
                <motion.span
                  initial={{
                    clipPath: 'inset(0 100% 0 0)',
                    opacity: 0.2,
                  }}
                  animate={{
                    clipPath: 'inset(0 0% 0 0)',
                    opacity: 1,
                  }}
                  transition={{
                    duration: letterDuration,
                    delay: startDelay,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className={`absolute inset-0 ${colorClass}`}
                >
                  {item.char}
                </motion.span>

                {/* Active writing caret moving letter-by-letter */}
                <motion.span
                  initial={{ opacity: 0 }}
                  animate={
                    isLast
                      ? { opacity: [0, 1, 1, 0, 1, 0] }
                      : { opacity: [0, 1, 1, 0] }
                  }
                  transition={
                    isLast
                      ? {
                          duration: 0.9,
                          delay: startDelay,
                          times: [0, 0.08, 0.4, 0.6, 0.8, 1],
                          ease: 'linear',
                        }
                      : {
                          duration: letterDuration + 0.03,
                          delay: startDelay,
                          times: [0, 0.1, 0.85, 1],
                          ease: 'linear',
                        }
                  }
                  className="pointer-events-none absolute -right-[0.06em] top-[10%] bottom-[12%] w-[2px] sm:w-[3px] rounded-full bg-[#E50914] shadow-[0_0_10px_rgba(229,9,20,0.85)]"
                />
              </span>
            );
          })}
        </div>

        {/* Ink Signature Underline Sweep */}
        {!prefersReducedMotion && (
          <svg
            viewBox="0 0 320 18"
            fill="none"
            aria-hidden="true"
            className="w-[86%] max-w-[340px] h-3.5 sm:h-4 mt-2.5 overflow-visible"
          >
            <motion.path
              d="M 6 11 Q 96 3 182 9 T 314 6"
              stroke="#E50914"
              strokeWidth="2.5"
              strokeLinecap="round"
              initial={{ pathLength: 0, opacity: 0 }}
              animate={{ pathLength: 1, opacity: [0, 1, 0.9] }}
              transition={{
                pathLength: { duration: 0.62, delay: 1.55, ease: [0.22, 1, 0.36, 1] },
                opacity: { duration: 0.25, delay: 1.55 },
              }}
            />
          </svg>
        )}
      </div>
    </motion.div>
  );
}
