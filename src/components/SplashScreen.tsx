import { motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';

interface SplashScreenProps {
  onComplete: () => void;
}

const SPLASH_DURATION_MS = 3000;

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
      {/* Subtle ambient glow behind the centered logo */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute w-52 h-52 sm:w-72 sm:h-72 md:w-96 md:h-96 lg:w-[28rem] lg:h-[28rem] rounded-full bg-[#E50914]/20 blur-3xl"
      />

      {/* Simple Centered Logo + ONEWALL Stack */}
      <div className="relative flex flex-col items-center justify-center gap-4 md:gap-6 lg:gap-7 px-6">
        <motion.img
          src="/onewallnewlogo.png?v=6"
          alt="ONEWALL"
          initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.86, y: 8 }}
          animate={
            prefersReducedMotion
              ? { opacity: [0, 1, 1] }
              : { opacity: [0, 1, 1, 1], scale: [0.86, 1, 1.02, 1], y: [8, 0, 0, 0] }
          }
          transition={
            prefersReducedMotion
              ? { duration: 2.6, times: [0, 0.25, 1], ease: 'easeOut' }
              : { duration: 2.6, times: [0, 0.22, 0.65, 1], ease: [0.16, 1, 0.3, 1] }
          }
          className="w-20 h-20 sm:w-28 sm:h-28 md:w-36 md:h-36 lg:w-44 lg:h-44 xl:w-48 xl:h-48 object-contain drop-shadow-[0_14px_40px_rgba(229,9,20,0.28)]"
        />

        <motion.span
          initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
          animate={
            prefersReducedMotion
              ? { opacity: [0, 1, 1] }
              : { opacity: [0, 0, 1, 1], y: [10, 10, 0, 0] }
          }
          transition={
            prefersReducedMotion
              ? { duration: 2.6, times: [0, 0.3, 1], ease: 'easeOut' }
              : { duration: 2.6, times: [0, 0.1, 0.32, 1], ease: [0.16, 1, 0.3, 1] }
          }
          className="font-serif font-bold tracking-[0.22em] md:tracking-[0.26em] text-2xl sm:text-3xl md:text-5xl lg:text-6xl xl:text-7xl leading-none"
        >
          <span className="text-[#E5E5E5]">ONE</span>
          <span className="text-[#E50914]">WALL</span>
        </motion.span>
      </div>
    </motion.div>
  );
}
