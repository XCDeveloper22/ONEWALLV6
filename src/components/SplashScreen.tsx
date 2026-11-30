import { motion } from 'motion/react';
import { OnewallLogo } from './OnewallLogo';

export function SplashScreen() {
  return (
    <motion.div
      key="splash-screen"
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.02 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-gradient-to-br from-[#3B0615] via-[#6D102A] to-[#9F1239] px-6 pt-safe pb-safe"
      aria-label="ONEWALL loading"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.92, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: -4 }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        className="flex flex-col items-center justify-center"
      >
        <OnewallLogo size="lg" showWordmark={true} inverted={true} />
      </motion.div>
    </motion.div>
  );
}
