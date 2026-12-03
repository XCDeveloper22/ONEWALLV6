import { BookOpen, ExternalLink, Loader2, MessageSquare, Moon, Sun, Users } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { useViewport } from '../hooks/useViewport';
import { DISCORD_SERVER_URL } from '../lib/identity';
import { isLoginRoute, LOGIN_PATH, syncCleanUrl } from '../lib/router';
import { useThemeMode } from '../services/moderationService';
import { INITIAL_OAUTH_URL_FLAGS, supabase } from '../supabaseClient';
import { AndroidApkDownloadButton } from './AndroidApkDownloadButton';
import { DiscordIcon } from './DiscordIcon';
import { type LegalAndAboutTab, LegalPagesModal } from './LegalPagesModal';
import { OnewallLogo } from './OnewallLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface LoginViewProps {
  initialError?: string | null;
}

function getOAuthErrorFromUrl(): string | null {
  if (typeof window === 'undefined') return null;

  const searchParams = new URLSearchParams(window.location.search);
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const errorDesc =
    searchParams.get('error_description') ||
    hashParams.get('error_description') ||
    searchParams.get('error') ||
    hashParams.get('error');

  if (!errorDesc) return null;

  try {
    return decodeURIComponent(errorDesc.replace(/\+/g, ' '));
  } catch {
    return errorDesc;
  }
}

function GoogleIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <span className="w-5 h-5 rounded-full bg-white flex items-center justify-center shrink-0 shadow-2xs">
      <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="#4285F4"
          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
        />
        <path
          fill="#FBBC05"
          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
        />
        <path
          fill="#EA4335"
          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
        />
      </svg>
    </span>
  );
}

const AMBIENT_PARTICLES = [
  { id: 1, x: 14, y: 82, size: 3, duration: 16, delay: 0 },
  { id: 2, x: 26, y: 88, size: 2.5, duration: 20, delay: 3 },
  { id: 3, x: 42, y: 92, size: 4, duration: 18, delay: 1.5 },
  { id: 4, x: 58, y: 85, size: 2.5, duration: 22, delay: 4 },
  { id: 5, x: 74, y: 89, size: 3.5, duration: 17, delay: 2 },
  { id: 6, x: 88, y: 76, size: 2, duration: 21, delay: 5 },
  { id: 7, x: 20, y: 64, size: 3, duration: 19, delay: 6 },
  { id: 8, x: 82, y: 62, size: 2.5, duration: 24, delay: 1 },
];

function LoginAnimatedBackground() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden select-none">
      {/* 1. Visibly Moving Multi-Color Gradient Mesh Layer */}
      <motion.div
        animate={{
          backgroundPosition: ['0% 0%', '100% 100%', '0% 100%', '100% 0%', '0% 0%'],
        }}
        transition={{
          duration: 18,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
        className="absolute -inset-[30%] opacity-40 dark:opacity-60 blur-[65px] will-change-transform"
        style={{
          backgroundImage:
            'radial-gradient(circle at 20% 25%, rgba(190, 18, 60, 0.45) 0%, transparent 45%), radial-gradient(circle at 80% 30%, rgba(136, 19, 55, 0.45) 0%, transparent 45%), radial-gradient(circle at 75% 75%, rgba(244, 63, 94, 0.4) 0%, transparent 50%), radial-gradient(circle at 25% 80%, rgba(124, 58, 237, 0.35) 0%, transparent 45%), radial-gradient(circle at 50% 50%, rgba(251, 113, 133, 0.25) 0%, transparent 45%)',
          backgroundSize: '200% 200%',
        }}
      />

      {/* 2. Moving / Drifting Futuristic Coordinate Grid */}
      <motion.div
        animate={{
          x: [0, -48],
          y: [0, -48],
        }}
        transition={{
          repeat: Infinity,
          ease: 'linear',
          duration: 20,
        }}
        className="absolute -top-12 -left-12 -right-12 -bottom-12 glass-futuristic-grid opacity-75 dark:opacity-85"
      />

      {/* 3. Sweeping Colorful Aurora Ribbon (Visibly Shifting Rainbow-Crimson Spectrum) */}
      <motion.div
        animate={{
          rotate: [0, 360],
          scale: [0.95, 1.15, 0.95],
        }}
        transition={{
          duration: 28,
          repeat: Infinity,
          ease: 'linear',
        }}
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[1100px] h-[1100px] rounded-full opacity-35 dark:opacity-50 blur-[75px] pointer-events-none will-change-transform"
        style={{
          background:
            'conic-gradient(from 0deg, rgba(159,18,57,0.45), rgba(225,29,72,0.4), rgba(244,63,94,0.35), rgba(124,58,237,0.3), rgba(245,158,11,0.25), rgba(88,11,31,0.5), rgba(159,18,57,0.45))',
        }}
      />

      {/* 4. Vivid Crimson / Ruby Aurora Orb (Drifting Top-Left to Center) */}
      <motion.div
        animate={{
          x: [-70, 110, 30, -70],
          y: [-60, 80, 120, -60],
          scale: [1, 1.25, 0.95, 1],
        }}
        transition={{
          duration: 16,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
        className="absolute -top-32 -left-20 w-[540px] h-[540px] rounded-full bg-gradient-to-br from-[#BE123C]/35 via-[#9F1239]/30 to-rose-500/20 dark:from-[#BE123C]/55 dark:via-[#9F1239]/45 dark:to-rose-600/30 blur-[90px] will-change-transform"
      />

      {/* 5. Rich Wine & Royal Maroon Orb (Drifting Bottom-Right to Center) */}
      <motion.div
        animate={{
          x: [90, -80, 40, 90],
          y: [70, -100, -40, 70],
          scale: [1.15, 0.9, 1.28, 1.15],
        }}
        transition={{
          duration: 20,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
        className="absolute -bottom-32 -right-20 w-[560px] h-[560px] rounded-full bg-gradient-to-tl from-[#580B1F]/40 via-[#881337]/30 to-[#4C0519]/25 dark:from-[#580B1F]/65 dark:via-[#881337]/50 dark:to-[#4C0519]/40 blur-[95px] will-change-transform"
      />

      {/* 6. Warm Sunset Amber-Rose Orb (Drifting Right-Center) */}
      <motion.div
        animate={{
          x: [40, -90, -30, 40],
          y: [-80, 40, 100, -80],
          scale: [0.92, 1.2, 1, 0.92],
        }}
        transition={{
          duration: 22,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
        className="absolute top-1/4 right-[5%] w-[460px] h-[460px] rounded-full bg-gradient-to-tr from-[#E11D48]/30 via-[#FB7185]/25 to-amber-500/20 dark:from-[#E11D48]/45 dark:via-rose-500/35 dark:to-amber-500/25 blur-[85px] will-change-transform"
      />

      {/* 7. Deep Cyber Violet Ambient Orb (Drifting Bottom-Left) */}
      <motion.div
        animate={{
          x: [-50, 70, -90, -50],
          y: [50, -60, 80, 50],
          scale: [1, 1.2, 0.9, 1],
        }}
        transition={{
          duration: 19,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
        className="absolute bottom-1/5 -left-16 w-[420px] h-[420px] rounded-full bg-gradient-to-tr from-purple-700/25 via-indigo-600/20 to-rose-600/15 dark:from-purple-600/40 dark:via-indigo-500/30 dark:to-rose-500/25 blur-[90px] will-change-transform"
      />

      {/* 8. Floating Micro Ambient Particles */}
      {AMBIENT_PARTICLES.map((p) => (
        <motion.div
          key={p.id}
          initial={{
            x: `${p.x}vw`,
            y: `${p.y}vh`,
            opacity: 0,
          }}
          animate={{
            y: [`${p.y}vh`, `${p.y - 40}vh`],
            opacity: [0, 0.85, 0],
            scale: [0.8, 1.3, 0.8],
          }}
          transition={{
            duration: p.duration,
            delay: p.delay,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
          style={{ width: `${p.size}px`, height: `${p.size}px` }}
          className="absolute rounded-full bg-[#BE123C]/60 dark:bg-rose-200/80 shadow-[0_0_10px_rgba(244,63,94,0.8)] will-change-transform"
        />
      ))}
    </div>
  );
}

export function LoginView({ initialError = null }: LoginViewProps) {
  const viewport = useViewport();
  const [theme, , toggleTheme] = useThemeMode();
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [legalModalTab, setLegalModalTab] = useState<LegalAndAboutTab | null>(null);
  const [oauthUrl, setOauthUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(
    () => initialError ?? getOAuthErrorFromUrl(),
  );

  useEffect(() => {
    if (
      !INITIAL_OAUTH_URL_FLAGS.hasAuthCallback &&
      !isLoginRoute(window.location.pathname)
    ) {
      syncCleanUrl(LOGIN_PATH, 'replace');
    }
  }, []);

  const isInIframe =
    typeof window !== 'undefined' &&
    (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();

  useEffect(() => {
    if (!isInIframe) return;

    let cancelled = false;
    void (async () => {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}${LOGIN_PATH}`,
          queryParams: {
            prompt: 'select_account',
          },
          skipBrowserRedirect: true,
        },
      });

      if (cancelled) return;
      if (error) {
        setErrorMessage(error.message);
      } else if (data?.url) {
        setOauthUrl(data.url);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isInIframe]);

  async function handleDirectSignIn() {
    if (isSigningIn) return;
    setIsSigningIn(true);
    setErrorMessage(null);

    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}${LOGIN_PATH}`,
        queryParams: {
          prompt: 'select_account',
        },
      },
    });

    if (error) {
      setErrorMessage(error.message || 'Could not start Gmail sign-in. Please try again.');
      setIsSigningIn(false);
    }
  }

  return (
    <motion.div
      key="login-view"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 0.99 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      style={{ minHeight: `${viewport.visualHeight}px` }}
      className="relative w-full glass-canvas text-[#1C1014] dark:text-[#F1F4F9] flex flex-col overflow-x-hidden overflow-y-auto"
    >
      {/* Animated Moving Background: Drifting Coordinate Grid, Floating Aurora Orbs & Stardust Particles */}
      <LoginAnimatedBackground />

      {/* Minimal Top Bar: Brand + Theme Switch Only (Zero Redundancy) */}
      <header className="sticky top-0 z-20 w-full glass-bar border-b glass-divider pt-safe">
        <div className="max-w-[1120px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <OnewallLogo
            size="sm"
            showWordmark={true}
            wordmarkClassName="text-[#2E0712] dark:text-white"
          />

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="w-10 h-10 rounded-xl glass-subtle inline-flex items-center justify-center text-[#4A353C] dark:text-zinc-200 hover:text-[#1C1014] dark:hover:text-white cursor-pointer shrink-0"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Centered Simple Glass Login Card with Moving Color Aura & Campus Elements */}
      <main className="relative z-10 flex-1 w-full flex flex-col items-center justify-center px-4 py-8 sm:py-12">
        <div className="relative w-full max-w-[440px]">
          {/* Animated Moving Color Aura around the Login Card */}
          <motion.div
            animate={{
              rotate: [0, 360],
              scale: [0.97, 1.04, 0.97],
            }}
            transition={{
              duration: 14,
              repeat: Infinity,
              ease: 'linear',
            }}
            className="pointer-events-none absolute -inset-2.5 rounded-[36px] bg-gradient-to-tr from-[#9F1239]/50 via-[#FB7185]/40 via-[#7C3AED]/35 to-[#BE123C]/50 dark:from-[#9F1239]/70 dark:via-rose-500/55 dark:via-purple-600/40 dark:to-[#881337]/70 blur-xl will-change-transform"
          />

          {/* Floating Campus Community Cards (Desktop) */}
          <motion.div
            animate={{ y: [-8, 8, -8] }}
            transition={{ duration: 5.5, repeat: Infinity, ease: 'easeInOut' }}
            className="hidden xl:flex items-center gap-3 px-3.5 py-2.5 rounded-2xl glass-modal border border-white/40 dark:border-white/15 shadow-xl absolute -left-52 top-6 pointer-events-none z-20 backdrop-blur-xl"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#881337] to-[#BE123C] text-white flex items-center justify-center shrink-0 shadow-xs">
              <MessageSquare className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="text-left">
              <p className="text-xs font-bold text-[#1C1014] dark:text-white leading-tight">Campus Wall</p>
              <p className="text-[11px] text-[#5C434B] dark:text-zinc-400 leading-tight mt-0.5">Posts, polls & stories</p>
            </div>
          </motion.div>

          <motion.div
            animate={{ y: [8, -8, 8] }}
            transition={{ duration: 6.5, repeat: Infinity, ease: 'easeInOut', delay: 0.8 }}
            className="hidden xl:flex items-center gap-3 px-3.5 py-2.5 rounded-2xl glass-modal border border-white/40 dark:border-white/15 shadow-xl absolute -left-56 bottom-16 pointer-events-none z-20 backdrop-blur-xl"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#580B1F] to-[#881337] text-white flex items-center justify-center shrink-0 shadow-xs">
              <BookOpen className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="text-left">
              <p className="text-xs font-bold text-[#1C1014] dark:text-white leading-tight">Study & Notes</p>
              <p className="text-[11px] text-[#5C434B] dark:text-zinc-400 leading-tight mt-0.5">Verified peer tutoring</p>
            </div>
          </motion.div>

          <motion.div
            animate={{ y: [8, -8, 8] }}
            transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut', delay: 0.4 }}
            className="hidden xl:flex items-center gap-3 px-3.5 py-2.5 rounded-2xl glass-modal border border-white/40 dark:border-white/15 shadow-xl absolute -right-52 top-6 pointer-events-none z-20 backdrop-blur-xl"
          >
            <div className="w-9 h-9 rounded-xl bg-white/95 dark:bg-white/10 p-0.5 flex items-center justify-center shrink-0 shadow-xs border border-black/5 dark:border-white/20">
              <img src="/onewallnewlogo.png?v=6" alt="" className="w-full h-full object-contain" />
            </div>
            <div className="text-left">
              <p className="text-xs font-bold text-[#1C1014] dark:text-white leading-tight">ONEWALL AI</p>
              <p className="text-[11px] text-[#5C434B] dark:text-zinc-400 leading-tight mt-0.5">Smart study partner</p>
            </div>
          </motion.div>

          <motion.div
            animate={{ y: [-8, 8, -8] }}
            transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut', delay: 1.2 }}
            className="hidden xl:flex items-center gap-3 px-3.5 py-2.5 rounded-2xl glass-modal border border-white/40 dark:border-white/15 shadow-xl absolute -right-56 bottom-16 pointer-events-none z-20 backdrop-blur-xl"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-rose-600 via-rose-700 to-amber-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Users className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="text-left">
              <p className="text-xs font-bold text-[#1C1014] dark:text-white leading-tight">Student Hub</p>
              <p className="text-[11px] text-[#5C434B] dark:text-zinc-400 leading-tight mt-0.5">Clubs, events & live chats</p>
            </div>
          </motion.div>

          <div className="relative w-full glass-modal rounded-3xl p-6 sm:p-8">
            <div className="text-center">
              <h1 className="font-serif text-2xl sm:text-[26px] font-bold tracking-tight text-[#1C1014] dark:text-white">
                Sign in to ONEWALL
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-[#4A353C] dark:text-zinc-300 max-w-[32ch] mx-auto">
                Log in with your email account to join your campus wall.
              </p>
            </div>

            <div className="mt-6">
              {isInIframe && oauthUrl ? (
                <motion.a
                  href={oauthUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  whileTap={{ scale: 0.99 }}
                  transition={{ duration: 0.14 }}
                  className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 min-h-[48px] text-[15px] font-semibold text-white bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 rounded-xl transition-all whitespace-nowrap shadow-lg shadow-[#881337]/20"
                >
                  <GoogleIcon />
                  <span>Continue with Gmail</span>
                </motion.a>
              ) : (
                <motion.button
                  type="button"
                  onClick={() => void handleDirectSignIn()}
                  disabled={isSigningIn}
                  aria-busy={isSigningIn}
                  whileTap={{ scale: 0.99 }}
                  transition={{ duration: 0.14 }}
                  className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 min-h-[48px] text-[15px] font-semibold text-white bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 rounded-xl transition-all whitespace-nowrap cursor-pointer disabled:opacity-65 shadow-lg shadow-[#881337]/20"
                >
                  {isSigningIn ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                  ) : (
                    <GoogleIcon />
                  )}
                  <span>{isSigningIn ? 'Connecting...' : 'Continue with Gmail'}</span>
                </motion.button>
              )}

              <AnimatePresence>
                {errorMessage && (
                  <motion.div
                    key="auth-error"
                    role="alert"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18 }}
                    className="mt-4 w-full text-xs text-red-700 dark:text-red-200 bg-red-500/10 dark:bg-red-500/15 backdrop-blur-md border border-red-500/25 rounded-xl px-4 py-2.5 text-left leading-relaxed"
                  >
                    <p>{errorMessage}</p>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="mt-5 pt-5 border-t glass-divider space-y-2.5">
                <AndroidApkDownloadButton variant="login" className="w-full" />
                <PWAInstallButton variant="login" className="w-full" />
              </div>
            </div>

            {/* Single Non-Redundant Footer Links */}
            <div className="mt-6 pt-4 border-t glass-divider flex flex-wrap items-center justify-between gap-x-3 gap-y-2 text-xs text-[#5C434B] dark:text-zinc-400">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setLegalModalTab('about')}
                  className="hover:text-[#1C1014] dark:hover:text-white hover:underline underline-offset-4 cursor-pointer"
                >
                  About
                </button>
                <button
                  type="button"
                  onClick={() => setLegalModalTab('guidelines')}
                  className="hover:text-[#1C1014] dark:hover:text-white hover:underline underline-offset-4 cursor-pointer"
                >
                  Guidelines
                </button>
                <button
                  type="button"
                  onClick={() => setLegalModalTab('terms')}
                  className="hover:text-[#1C1014] dark:hover:text-white hover:underline underline-offset-4 cursor-pointer"
                >
                  Terms
                </button>
                <button
                  type="button"
                  onClick={() => setLegalModalTab('privacy')}
                  className="hover:text-[#1C1014] dark:hover:text-white hover:underline underline-offset-4 cursor-pointer"
                >
                  Privacy
                </button>
              </div>

              <a
                href={DISCORD_SERVER_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-semibold text-[#881337] dark:text-rose-300 hover:underline underline-offset-4"
              >
                <DiscordIcon className="w-3.5 h-3.5 shrink-0" />
                <span>Join Discord</span>
                <ExternalLink className="w-3 h-3 opacity-75" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>

        {/* Website Community Tags directly below the card */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2 max-w-md px-2 text-center text-[12px] font-medium text-[#5C434B] dark:text-zinc-400 select-none">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full glass-subtle border border-black/5 dark:border-white/10 shadow-2xs">
            <span className="w-1.5 h-1.5 rounded-full bg-[#881337] animate-pulse" />
            Campus Wall
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full glass-subtle border border-black/5 dark:border-white/10 shadow-2xs">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
            ONEWALL AI
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full glass-subtle border border-black/5 dark:border-white/10 shadow-2xs">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
            Study Notes
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full glass-subtle border border-black/5 dark:border-white/10 shadow-2xs">
            <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-pulse" />
            Student Clubs
          </span>
        </div>
      </main>

      <LegalPagesModal
        isOpen={legalModalTab !== null}
        initialTab={legalModalTab ?? 'about'}
        onClose={() => setLegalModalTab(null)}
      />
    </motion.div>
  );
}
