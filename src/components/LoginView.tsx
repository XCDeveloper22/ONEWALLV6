import { ExternalLink, Loader2, Moon, Sun } from 'lucide-react';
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
      {/* Subtle Futuristic Coordinate Grid & Ambient Glass Glow */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute inset-0 glass-futuristic-grid opacity-75" />
        <div className="absolute -top-32 -left-24 w-[460px] h-[460px] rounded-full bg-[#9F1239]/12 dark:bg-[#9F1239]/26 blur-[120px]" />
        <div className="absolute -bottom-32 -right-24 w-[440px] h-[440px] rounded-full bg-emerald-500/10 dark:bg-emerald-500/18 blur-[120px]" />
      </div>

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

      {/* Centered Simple Glass Login Card */}
      <main className="relative z-10 flex-1 w-full flex flex-col items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-[440px] glass-modal rounded-3xl p-6 sm:p-8">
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
      </main>

      <LegalPagesModal
        isOpen={legalModalTab !== null}
        initialTab={legalModalTab ?? 'about'}
        onClose={() => setLegalModalTab(null)}
      />
    </motion.div>
  );
}
