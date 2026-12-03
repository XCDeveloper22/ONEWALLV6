import {
  BookOpen,
  ExternalLink,
  Loader2,
  MessageSquareLock,
  Moon,
  Radio,
  Sparkles,
  Sun,
  Users,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import heroGlassImg from '../assets/images/dark_futuristic_glass_1796320189753.jpg';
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

const COMMUNITY_MODULES = [
  {
    title: 'Community Wall & Stories',
    description: 'Share campus updates, polls, and 24-hour photo stories with your circle.',
    icon: Users,
    accentClass: 'text-rose-600 dark:text-rose-300',
  },
  {
    title: 'Anonymous Mode & Chat',
    description: 'Post candid confessions with a custom nickname and pixel avatar.',
    icon: MessageSquareLock,
    accentClass: 'text-emerald-600 dark:text-emerald-300',
  },
  {
    title: 'AI Study Suite',
    description: 'Turn class notes into reviewers, flashcards, and step-by-step math help.',
    icon: BookOpen,
    accentClass: 'text-sky-600 dark:text-sky-300',
  },
  {
    title: 'Live Streams & Calls',
    description: 'Drop into live voice rooms, mini-games, and private campus DMs.',
    icon: Radio,
    accentClass: 'text-amber-600 dark:text-amber-300',
  },
] as const;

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

export function LoginView({ initialError = null }: LoginViewProps) {
  const viewport = useViewport();
  const [theme, , toggleTheme] = useThemeMode();
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [legalModalTab, setLegalModalTab] = useState<LegalAndAboutTab | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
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

  function renderPrimarySignInAction(compact = false) {
    const baseClasses = compact
      ? 'inline-flex items-center justify-center gap-2 px-4 min-h-[38px] text-xs font-semibold text-white bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 rounded-xl transition-all whitespace-nowrap shadow-sm cursor-pointer disabled:opacity-65'
      : 'w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 min-h-[48px] text-[15px] font-semibold text-white bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 rounded-xl transition-all whitespace-nowrap shadow-lg shadow-[#881337]/25 cursor-pointer disabled:opacity-65';

    if (isInIframe && oauthUrl) {
      return (
        <motion.a
          href={oauthUrl}
          target="_blank"
          rel="noopener noreferrer"
          whileTap={{ scale: 0.99 }}
          transition={{ duration: 0.14 }}
          className={baseClasses}
        >
          {!compact && <GoogleIcon />}
          <span>{compact ? 'Sign In' : 'Continue with Gmail'}</span>
        </motion.a>
      );
    }

    return (
      <motion.button
        type="button"
        onClick={() => void handleDirectSignIn()}
        disabled={isSigningIn}
        aria-busy={isSigningIn}
        whileTap={{ scale: 0.99 }}
        transition={{ duration: 0.14 }}
        className={baseClasses}
      >
        {isSigningIn ? (
          <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
        ) : (
          !compact && <GoogleIcon />
        )}
        <span>
          {compact
            ? isSigningIn
              ? 'Connecting...'
              : 'Sign In'
            : isSigningIn
              ? 'Connecting...'
              : 'Continue with Gmail'}
        </span>
      </motion.button>
    );
  }

  return (
    <motion.div
      key="login-view"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 0.99 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
      style={{ minHeight: `${viewport.visualHeight}px` }}
      className="relative w-full glass-canvas text-[#1C1014] dark:text-[#F1F4F9] flex flex-col overflow-x-hidden overflow-y-auto"
    >
      {/* Architectural Futuristic Coordinate Grid & Ambient Glass Orbs */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute inset-0 glass-futuristic-grid opacity-80" />
        <div className="absolute -top-32 -left-24 w-[480px] h-[480px] rounded-full bg-[#9F1239]/20 dark:bg-[#9F1239]/26 blur-[120px]" />
        <div className="absolute top-[18%] -right-28 w-[440px] h-[440px] rounded-full bg-emerald-500/14 dark:bg-emerald-500/18 blur-[120px]" />
        <div className="absolute -bottom-36 left-1/3 w-[520px] h-[360px] rounded-full bg-sky-500/10 dark:bg-sky-500/12 blur-[130px]" />
      </div>

      {/* Top Glass Header Bar */}
      <header className="sticky top-0 z-20 w-full glass-bar border-b glass-divider pt-safe">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <OnewallLogo
            size="sm"
            showWordmark={true}
            wordmarkClassName="text-[#2E0712] dark:text-white"
          />

          <nav
            aria-label="Login navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#4A353C] dark:text-zinc-300"
          >
            <button
              type="button"
              onClick={() => setLegalModalTab('about')}
              className="hover:text-[#1C1014] dark:hover:text-white transition-colors cursor-pointer"
            >
              About
            </button>
            <button
              type="button"
              onClick={() => setLegalModalTab('guidelines')}
              className="hover:text-[#1C1014] dark:hover:text-white transition-colors cursor-pointer"
            >
              Guidelines
            </button>
            <a
              href={DISCORD_SERVER_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 hover:text-[#1C1014] dark:hover:text-white transition-colors"
            >
              <span>Discord</span>
              <ExternalLink className="w-3.5 h-3.5 opacity-70" aria-hidden="true" />
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="w-10 h-10 rounded-xl glass-subtle inline-flex items-center justify-center text-[#4A353C] dark:text-zinc-200 hover:text-[#1C1014] dark:hover:text-white cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <div className="hidden sm:block">{renderPrimarySignInAction(true)}</div>
          </div>
        </div>
      </header>

      {/* Main Responsive Split Dashboard */}
      <main className="relative z-10 flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-10 items-stretch">
          {/* Sign-In Console (First on Mobile, Right Column on Desktop) */}
          <section
            aria-labelledby="login-console-heading"
            className="lg:col-span-5 order-1 lg:order-2 flex flex-col"
          >
            <div className="flex-1 glass-modal rounded-3xl p-6 sm:p-8 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-3">
                  <OnewallLogo
                    size="sm"
                    showWordmark={false}
                  />
                  <span className="text-[11px] font-mono uppercase tracking-[0.16em] text-emerald-700 dark:text-emerald-300 font-semibold">
                    Member Access
                  </span>
                </div>

                <h1
                  id="login-console-heading"
                  className="mt-5 font-serif text-2xl sm:text-[28px] font-bold tracking-tight leading-tight text-[#1C1014] dark:text-white"
                >
                  Sign in to ONEWALL
                </h1>
                <p className="mt-2 text-sm sm:text-[15px] leading-relaxed text-[#4A353C] dark:text-zinc-300">
                  Use your email account to enter your campus wall, voice streams, and study workspace.
                </p>

                <div className="mt-6">
                  {renderPrimarySignInAction(false)}
                </div>

                <AnimatePresence>
                  {errorMessage && (
                    <motion.div
                      key="auth-error"
                      role="alert"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.18 }}
                      className="mt-4 w-full text-xs text-red-700 dark:text-red-200 bg-red-500/10 dark:bg-red-500/15 backdrop-blur-md border border-red-500/25 rounded-xl px-4 py-3 text-left leading-relaxed"
                    >
                      <p>{errorMessage}</p>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="mt-6 pt-5 border-t glass-divider space-y-2.5">
                  <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#6B5058] dark:text-zinc-400 font-semibold">
                    Get the mobile app
                  </p>
                  <AndroidApkDownloadButton variant="login" className="w-full" />
                  <PWAInstallButton variant="login" className="w-full" />
                </div>
              </div>

              <div className="mt-6 pt-4 border-t glass-divider flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-[#5C434B] dark:text-zinc-400">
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
                  <button
                    type="button"
                    onClick={() => setLegalModalTab('cookies')}
                    className="hover:text-[#1C1014] dark:hover:text-white hover:underline underline-offset-4 cursor-pointer"
                  >
                    Cookies
                  </button>
                </div>

                <a
                  href={DISCORD_SERVER_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-semibold text-[#881337] dark:text-rose-300 hover:underline underline-offset-4"
                >
                  <DiscordIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>Discord</span>
                  <ExternalLink className="w-3 h-3 opacity-75" aria-hidden="true" />
                </a>
              </div>
            </div>
          </section>

          {/* Futuristic Community Showcase (Left Column on Desktop, Below Auth on Mobile) */}
          <section
            aria-labelledby="login-showcase-heading"
            className="lg:col-span-7 order-2 lg:order-1 flex flex-col justify-between"
          >
            <div>
              <p className="text-xs font-mono uppercase tracking-[0.18em] text-emerald-700 dark:text-emerald-300 font-semibold">
                ONEWALL Network · Campus, Chat &amp; Study
              </p>

              <h2
                id="login-showcase-heading"
                style={{ fontSize: 'clamp(1.85rem, 3.3vw, 3.05rem)' }}
                className="mt-2.5 font-serif font-bold tracking-tight leading-[1.08] text-[#1C1014] dark:text-white"
              >
                Where campus conversations, voice, and study converge.
              </h2>

              <p className="mt-3 text-sm sm:text-[15px] leading-relaxed text-[#4A353C] dark:text-zinc-300 max-w-[54ch]">
                A frosted dark workspace engineered for real-time campus feeds, anonymous confessions, study reviewers, and live audio rooms.
              </p>
            </div>

            <div className="mt-6 glass-surface rounded-3xl overflow-hidden">
              {/* Architectural Dark Glass Backdrop Visual */}
              <div className="relative h-44 sm:h-52 w-full overflow-hidden border-b glass-divider bg-gradient-to-br from-[#230610] via-[#0B0E17] to-[#041C16]">
                {!heroImgFailed && (
                  <img
                    src={heroGlassImg}
                    alt="Dark futuristic frosted glass architectural atrium representing ONEWALL"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                )}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-[#06070B]/88 via-[#06070B]/28 to-transparent"
                />
                <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5 flex items-end justify-between gap-4">
                  <div>
                    <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-emerald-300 font-semibold">
                      Unified Workspace
                    </p>
                    <p className="mt-1 font-serif text-lg sm:text-xl font-semibold text-white leading-snug">
                      Built for focused campus life
                    </p>
                  </div>
                  <span className="glass-icon-overlay w-10 h-10 rounded-xl flex items-center justify-center text-emerald-300 shrink-0">
                    <Sparkles className="w-4 h-4" aria-hidden="true" />
                  </span>
                </div>
              </div>

              {/* Hairline-Separated Feature Modules */}
              <div className="grid grid-cols-1 sm:grid-cols-2">
                {COMMUNITY_MODULES.map((item, idx) => {
                  const Icon = item.icon;
                  const borderClasses = [
                    idx < 2
                      ? 'border-b'
                      : idx < COMMUNITY_MODULES.length - 1
                        ? 'border-b sm:border-b-0'
                        : '',
                    idx % 2 === 0 ? 'sm:border-r' : '',
                    'glass-divider',
                  ]
                    .filter(Boolean)
                    .join(' ');

                  return (
                    <div
                      key={item.title}
                      className={`p-4 sm:p-5 flex items-start gap-3.5 ${borderClasses}`}
                    >
                      <span
                        className={`w-10 h-10 rounded-xl glass-subtle flex items-center justify-center shrink-0 ${item.accentClass}`}
                      >
                        <Icon className="w-[18px] h-[18px]" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-[#1C1014] dark:text-white leading-snug">
                          {item.title}
                        </h3>
                        <p className="mt-1 text-xs leading-relaxed text-[#5C434B] dark:text-zinc-300">
                          {item.description}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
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
