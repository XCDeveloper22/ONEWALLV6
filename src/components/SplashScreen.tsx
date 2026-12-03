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
      className="fixed inset-0 z-50 flex items-center justify-center glass-canvas px-6 pt-safe pb-safe overflow-hidden"
      aria-label="ONEWALL loading"
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 glass-futuristic-grid opacity-70" />
      <motion.div
        initial={{ opacity: 0, scale: 0.92, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: -4 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 px-8 py-6 rounded-3xl glass-modal flex flex-col items-center justify-center"
      >
        <OnewallLogo size="lg" showWordmark={true} />
      </motion.div>
    </motion.div>
  );
}
