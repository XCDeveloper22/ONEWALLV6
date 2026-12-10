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

const CAMPUS_FEATURE_STREAM = [
  { label: '🎓 Campus Social Wall', dot: 'bg-rose-500' },
  { label: '🤖 ONEWALL AI Assistant', dot: 'bg-[#881337]' },
  { label: '📚 Verified Study Notes', dot: 'bg-amber-500' },
  { label: '💬 Real-Time Campus Chat', dot: 'bg-violet-500' },
  { label: '⚡ Live Streams & Audio', dot: 'bg-emerald-500' },
  { label: '🎉 Student Clubs & Events', dot: 'bg-pink-500' },
  { label: '🔒 Student Verified Access', dot: 'bg-sky-500' },
];

function LoginAnimatedBackground() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden select-none">
      {/* 1. Visibly Moving Multi-Color Gradient Mesh Layer */}
      <div
        className="absolute -inset-[30%] opacity-55 dark:opacity-70 blur-[55px] animate-login-border will-change-transform"
        style={{
          backgroundImage:
            'radial-gradient(circle at 20% 25%, rgba(190, 18, 60, 0.55) 0%, transparent 45%), radial-gradient(circle at 80% 30%, rgba(136, 19, 55, 0.55) 0%, transparent 45%), radial-gradient(circle at 75% 75%, rgba(244, 63, 94, 0.5) 0%, transparent 50%), radial-gradient(circle at 25% 80%, rgba(124, 58, 237, 0.45) 0%, transparent 45%), radial-gradient(circle at 50% 50%, rgba(251, 113, 133, 0.35) 0%, transparent 45%)',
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
        className="absolute -top-12 -left-12 -right-12 -bottom-12 glass-futuristic-grid opacity-75 dark:opacity-85 pointer-events-none will-change-transform"
      />

      {/* 3. Sweeping Colorful Aurora Ribbon (Visibly Shifting Rainbow-Crimson Spectrum) */}
      <div
        className="absolute top-1/2 left-1/2 w-[1000px] lg:w-[1300px] h-[1000px] lg:h-[1300px] rounded-full opacity-45 dark:opacity-60 blur-[65px] pointer-events-none animate-login-aurora will-change-transform"
        style={{
          background:
            'conic-gradient(from 0deg, rgba(159,18,57,0.55), rgba(225,29,72,0.5), rgba(244,63,94,0.45), rgba(124,58,237,0.4), rgba(245,158,11,0.35), rgba(88,11,31,0.65), rgba(159,18,57,0.55))',
        }}
      />

      {/* 4. Vivid Crimson / Ruby Aurora Orb (Drifting Top-Left to Center) */}
      <div
        className="absolute -top-28 -left-16 w-[520px] h-[520px] rounded-full bg-gradient-to-br from-[#BE123C]/50 via-[#9F1239]/45 to-rose-500/35 dark:from-[#BE123C]/70 dark:via-[#9F1239]/60 dark:to-rose-600/45 blur-[65px] pointer-events-none animate-login-orb-1 will-change-transform"
      />

      {/* 5. Rich Wine & Royal Maroon Orb (Drifting Bottom-Right to Center) */}
      <div
        className="absolute -bottom-28 -right-16 w-[550px] h-[550px] rounded-full bg-gradient-to-tl from-[#580B1F]/55 via-[#881337]/45 to-[#4C0519]/40 dark:from-[#580B1F]/75 dark:via-[#881337]/65 dark:to-[#4C0519]/55 blur-[70px] pointer-events-none animate-login-orb-2 will-change-transform"
      />

      {/* 6. Warm Sunset Amber-Rose Orb (Drifting Right-Center) */}
      <div
        className="absolute top-1/4 right-[8%] w-[440px] h-[440px] rounded-full bg-gradient-to-tr from-[#E11D48]/45 via-[#FB7185]/35 to-amber-500/30 dark:from-[#E11D48]/60 dark:via-rose-500/45 dark:to-amber-500/35 blur-[60px] pointer-events-none animate-login-orb-3 will-change-transform"
      />

      {/* 7. Deep Cyber Violet Ambient Orb (Drifting Bottom-Left) */}
      <div
        className="absolute bottom-1/5 -left-12 w-[420px] h-[420px] rounded-full bg-gradient-to-tr from-purple-700/40 via-indigo-600/35 to-rose-600/30 dark:from-purple-600/55 dark:via-indigo-500/45 dark:to-rose-500/40 blur-[65px] pointer-events-none animate-login-orb-4 will-change-transform"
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
            y: [`${p.y}vh`, `${p.y - 45}vh`],
            opacity: [0, 0.9, 0],
            scale: [0.8, 1.4, 0.8],
          }}
          transition={{
            duration: p.duration,
            delay: p.delay,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
          style={{ width: `${p.size + 1}px`, height: `${p.size + 1}px` }}
          className="absolute rounded-full bg-[#BE123C]/75 dark:bg-rose-200/90 shadow-[0_0_12px_rgba(244,63,94,0.9)] will-change-transform"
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
      style={{ height: `${viewport.visualHeight}px` }}
      className="relative w-full glass-canvas text-[#1C1014] dark:text-[#F1F4F9] flex flex-col overflow-x-hidden overflow-y-auto overscroll-y-contain"
    >
      {/* Animated Moving Background: Drifting Coordinate Grid, Floating Aurora Orbs & Stardust Particles */}
      <LoginAnimatedBackground />

      {/* Minimal Top Bar: Brand + Theme Switch Only (Zero Redundancy) */}
      <header className="sticky top-0 z-20 w-full bg-[#050507] border-b border-white/15 pt-safe overflow-hidden">
        {/* Animated GIF Background scoped to <header> */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden bg-[#050507] select-none"
        >
          <img
            src="https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExeGVocXR4cDNqOXowdTg1MDJoN2dsazBnYnVjcjcyN3A4a2F2MXdwMCZlcD12MV9naWZzX3NlYXJjaCZjdD1n/5k00E7cigvvqnBYDdP/giphy.gif"
            alt=""
            className="w-full h-full object-cover object-center opacity-85"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-black/35 to-black/55" />
        </div>

        <div className="relative z-10 max-w-[1120px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <OnewallLogo
            size="sm"
            showWordmark={true}
            inverted={true}
            wordmarkClassName="text-white"
          />

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 inline-flex items-center justify-center text-zinc-100 hover:text-white cursor-pointer shrink-0 transition-colors"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Centered Simple Glass Login Card with Animated GIF Background & Campus Elements */}
      <main className="relative z-10 flex-1 w-full flex flex-col items-center justify-center px-4 py-6 sm:py-14 overflow-visible">
        {/* Animated GIF Background scoped to <main> */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden bg-[#050507] select-none"
        >
          <img
            src="https://media.giphy.com/media/v1.Y2lkPTc5MGI3NjExeGVocXR4cDNqOXowdTg1MDJoN2dsazBnYnVjcjcyN3A4a2F2MXdwMCZlcD12MV9naWZzX3NlYXJjaCZjdD1n/5k00E7cigvvqnBYDdP/giphy.gif"
            alt=""
            className="w-full h-full object-cover object-center opacity-85"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-black/30 to-black/60" />
        </div>

        <div className="relative z-10 w-full max-w-[440px]">
          {/* Mobile Symmetrical Top Feature Row (prevents corner overlap on narrow viewports) */}
          <div className="grid grid-cols-2 gap-2.5 mb-3.5 md:hidden pointer-events-none select-none">
            <div className="flex items-center gap-2.5 px-3 py-2 rounded-2xl glass-modal border border-white/60 dark:border-white/20 shadow-lg min-w-0">
              <div className="w-7 h-7 rounded-xl bg-gradient-to-br from-[#881337] to-[#BE123C] text-white flex items-center justify-center shrink-0 shadow-xs">
                <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
              </div>
              <p className="text-xs font-bold text-[#1C1014] dark:text-white leading-tight truncate">Campus Wall</p>
            </div>

            <div className="flex items-center gap-2.5 px-3 py-2 rounded-2xl glass-modal border border-white/60 dark:border-white/20 shadow-lg min-w-0">
              <div className="w-7 h-7 rounded-xl bg-white/95 dark:bg-white/10 p-0.5 flex items-center justify-center shrink-0 shadow-xs border border-black/5 dark:border-white/20">
                <img src="/onewallnewlogo.png?v=6" alt="" className="w-full h-full object-contain" />
              </div>
              <p className="text-xs font-bold text-[#1C1014] dark:text-white leading-tight truncate">ONEWALL AI</p>
            </div>
          </div>

          {/* Card Stack Wrapper (Aura + Animated Border + Glass Card + Desktop Floating Badges) */}
          <div className="relative w-full">
            {/* Animated Moving Color Aura around the Login Card */}
            <div
              className="pointer-events-none absolute -inset-4 sm:-inset-6 rounded-[40px] bg-gradient-to-tr from-[#9F1239]/70 via-[#FB7185]/55 via-[#7C3AED]/45 to-[#BE123C]/70 dark:from-[#9F1239]/90 dark:via-rose-500/70 dark:via-purple-600/50 dark:to-[#881337]/90 blur-2xl animate-login-aurora animate-login-glow will-change-transform"
            />

            {/* Active Liquid Moving Gradient Border on Login Card */}
            <div
              style={{
                backgroundImage:
                  'linear-gradient(115deg, #881337, #E11D48, #FB7185, #7C3AED, #F59E0B, #881337)',
              }}
              className="pointer-events-none absolute -inset-[2px] rounded-[26px] opacity-85 dark:opacity-95 blur-[0.5px] animate-login-border will-change-transform"
            />

            {/* Floating Campus Community Cards (Desktop & Tablet Side Stage) */}
            <motion.div
              animate={{
                y: [-14, 14, -14],
                x: [-8, 8, -8],
                rotate: [-3.5, 3.5, -3.5],
              }}
              transition={{ duration: 4.2, repeat: Infinity, ease: 'easeInOut' }}
              className="animate-login-float-1 hidden md:flex items-center gap-3 px-3.5 py-2.5 rounded-2xl glass-modal border border-white/60 dark:border-white/20 shadow-xl absolute -top-4 -left-36 lg:-left-44 xl:-left-52 pointer-events-none z-20 backdrop-blur-xl will-change-transform"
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
              animate={{
                y: [14, -14, 14],
                x: [8, -8, 8],
                rotate: [3.5, -3.5, 3.5],
              }}
              transition={{ duration: 4.9, repeat: Infinity, ease: 'easeInOut', delay: 0.4 }}
              className="animate-login-float-2 hidden md:flex items-center gap-3 px-3.5 py-2.5 rounded-2xl glass-modal border border-white/60 dark:border-white/20 shadow-xl absolute -bottom-4 -left-40 lg:-left-48 xl:-left-56 pointer-events-none z-20 backdrop-blur-xl will-change-transform"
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
              animate={{
                y: [14, -14, 14],
                x: [-8, 8, -8],
                rotate: [3, -3, 3],
              }}
              transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut', delay: 0.2 }}
              className="animate-login-float-3 hidden md:flex items-center gap-3 px-3.5 py-2.5 rounded-2xl glass-modal border border-white/60 dark:border-white/20 shadow-xl absolute -top-4 -right-36 lg:-right-44 xl:-right-52 pointer-events-none z-20 backdrop-blur-xl will-change-transform"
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
              animate={{
                y: [-14, 14, -14],
                x: [8, -8, 8],
                rotate: [-3, 3, -3],
              }}
              transition={{ duration: 5.3, repeat: Infinity, ease: 'easeInOut', delay: 0.7 }}
              className="animate-login-float-4 hidden md:flex items-center gap-3 px-3.5 py-2.5 rounded-2xl glass-modal border border-white/60 dark:border-white/20 shadow-xl absolute -bottom-4 -right-40 lg:-right-48 xl:-right-56 pointer-events-none z-20 backdrop-blur-xl will-change-transform"
            >
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-rose-600 via-rose-700 to-amber-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <Users className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="text-left">
                <p className="text-xs font-bold text-[#1C1014] dark:text-white leading-tight">Student Hub</p>
                <p className="text-[11px] text-[#5C434B] dark:text-zinc-400 leading-tight mt-0.5">Clubs, events & chats</p>
              </div>
            </motion.div>

            <div className="relative w-full glass-modal rounded-3xl p-5 sm:p-8">
              <div className="text-center">
                <h1 className="font-serif text-[22px] sm:text-[26px] font-bold tracking-tight text-[#1C1014] dark:text-white">
                  Sign in to ONEWALL
                </h1>
                <p className="mt-1.5 text-sm leading-relaxed text-[#4A353C] dark:text-zinc-300 max-w-[34ch] mx-auto text-balance">
                  Log in with your email account to join your campus wall.
                </p>
              </div>

              <div className="mt-5 sm:mt-6">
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
              <div className="mt-5 sm:mt-6 pt-3.5 border-t glass-divider flex flex-col items-center justify-center gap-1.5 text-xs text-[#5C434B] dark:text-zinc-400">
                <div className="flex flex-wrap items-center justify-center gap-x-1 gap-y-1">
                  <button
                    type="button"
                    onClick={() => setLegalModalTab('about')}
                    className="min-h-[36px] px-2 inline-flex items-center whitespace-nowrap hover:text-[#1C1014] dark:hover:text-white hover:underline underline-offset-4 cursor-pointer"
                  >
                    About
                  </button>
                  <span aria-hidden="true" className="opacity-45 select-none">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={() => setLegalModalTab('guidelines')}
                    className="min-h-[36px] px-2 inline-flex items-center whitespace-nowrap hover:text-[#1C1014] dark:hover:text-white hover:underline underline-offset-4 cursor-pointer"
                  >
                    Guidelines
                  </button>
                  <span aria-hidden="true" className="opacity-45 select-none">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={() => setLegalModalTab('terms')}
                    className="min-h-[36px] px-2 inline-flex items-center whitespace-nowrap hover:text-[#1C1014] dark:hover:text-white hover:underline underline-offset-4 cursor-pointer"
                  >
                    Terms
                  </button>
                  <span aria-hidden="true" className="opacity-45 select-none">
                    ·
                  </span>
                  <button
                    type="button"
                    onClick={() => setLegalModalTab('privacy')}
                    className="min-h-[36px] px-2 inline-flex items-center whitespace-nowrap hover:text-[#1C1014] dark:hover:text-white hover:underline underline-offset-4 cursor-pointer"
                  >
                    Privacy
                  </button>
                </div>

                <a
                  href={DISCORD_SERVER_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[36px] px-2 inline-flex items-center justify-center gap-1.5 whitespace-nowrap font-semibold text-[#881337] dark:text-rose-300 hover:underline underline-offset-4"
                >
                  <DiscordIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>Join Discord</span>
                  <ExternalLink className="w-3 h-3 shrink-0 opacity-75" aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>

          {/* Mobile Symmetrical Bottom Feature Row */}
          <div className="grid grid-cols-2 gap-2 mt-3 md:hidden pointer-events-none select-none">
            <div className="flex items-center gap-2 px-2.5 py-2 rounded-2xl glass-modal border border-white/60 dark:border-white/20 shadow-lg min-w-0">
              <div className="w-7 h-7 rounded-xl bg-gradient-to-br from-[#580B1F] to-[#881337] text-white flex items-center justify-center shrink-0 shadow-xs">
                <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              </div>
              <p className="text-xs font-bold text-[#1C1014] dark:text-white leading-tight truncate">Study & Notes</p>
            </div>

            <div className="flex items-center gap-2 px-2.5 py-2 rounded-2xl glass-modal border border-white/60 dark:border-white/20 shadow-lg min-w-0">
              <div className="w-7 h-7 rounded-xl bg-gradient-to-br from-rose-600 via-rose-700 to-amber-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <Users className="w-3.5 h-3.5" aria-hidden="true" />
              </div>
              <p className="text-xs font-bold text-[#1C1014] dark:text-white leading-tight truncate">Student Hub</p>
            </div>
          </div>
        </div>

        {/* Continuously Moving Animated Campus Feature Stream */}
        <div className="relative z-10 mt-5 sm:mt-10 w-full max-w-[440px] md:max-w-xl overflow-hidden py-2 pointer-events-none select-none [mask-image:linear-gradient(to_right,transparent,black_12%,black_88%,transparent)]">
          <div className="animate-login-marquee flex items-center gap-3 whitespace-nowrap w-max will-change-transform">
            {[...CAMPUS_FEATURE_STREAM, ...CAMPUS_FEATURE_STREAM, ...CAMPUS_FEATURE_STREAM].map((item, idx) => (
              <span
                key={idx}
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full glass-modal border border-black/8 dark:border-white/12 text-xs font-semibold text-[#1C1014] dark:text-zinc-200 shadow-xs"
              >
                <span className={`w-2 h-2 rounded-full ${item.dot} animate-pulse`} />
                <span className="leading-none">{item.label}</span>
              </span>
            ))}
          </div>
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
