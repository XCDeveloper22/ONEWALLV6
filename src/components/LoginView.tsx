import { ExternalLink, Info, Loader2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { useViewport } from '../hooks/useViewport';
import { DISCORD_SERVER_URL } from '../lib/identity';
import { isLoginRoute, LOGIN_PATH, syncCleanUrl } from '../lib/router';
import { INITIAL_OAUTH_URL_FLAGS, supabase } from '../supabaseClient';
import { AndroidApkDownloadButton } from './AndroidApkDownloadButton';
import { DiscordIcon } from './DiscordIcon';
import { LegalPagesModal } from './LegalPagesModal';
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
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isAboutOpen, setIsAboutOpen] = useState(false);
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
    <motion.main
      key="login-view"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 0.99 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
      style={{ minHeight: `${viewport.visualHeight}px` }}
      className="relative w-full bg-gradient-to-br from-[#3B0615] via-[#6D102A] to-[#9F1239] dark:from-[#120408] dark:via-[#2D0611] dark:to-[#4C0519] text-[#1C1014] dark:text-zinc-100 flex flex-col items-center justify-center px-4 py-8 overflow-y-auto overflow-x-hidden"
    >
      {/* Self-Contained ONEWALL Architectural Backdrop */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-28 -left-24 w-[28rem] h-[28rem] rounded-full bg-[#F6DF8D]/15 blur-3xl" />
        <div className="absolute -bottom-32 -right-24 w-[32rem] h-[32rem] rounded-full bg-[#E11D48]/25 blur-3xl" />
        <div
          className="absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'radial-gradient(circle at 1px 1px, rgba(255,255,255,0.9) 1px, transparent 0)',
            backgroundSize: '28px 28px',
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#2B0612]/25 via-transparent to-[#1C040C]/45" />
      </div>

      <div className="relative z-10 w-full max-w-[400px] bg-white/88 dark:bg-zinc-900/85 backdrop-blur-2xl border border-white/60 dark:border-white/15 ring-1 ring-white/25 rounded-3xl p-6 sm:p-8 shadow-[0_32px_80px_-16px_rgba(15,3,8,0.58)] flex flex-col items-center text-center text-[#1C1014] dark:text-zinc-100">
        <OnewallLogo
          size="md"
          showWordmark={true}
          wordmarkClassName="text-[#2E0712] dark:text-white"
        />

        <p className="mt-2.5 text-sm text-[#5C434B]">
          Log in using your email account
        </p>

        <div className="w-full mt-6">
          {isInIframe && oauthUrl ? (
            <motion.a
              href={oauthUrl}
              target="_blank"
              rel="noopener noreferrer"
              whileTap={{ scale: 0.99 }}
              transition={{ duration: 0.14 }}
              className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 min-h-[46px] text-[15px] font-semibold text-white bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 rounded-xl transition-all whitespace-nowrap shadow-xs"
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
              className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 min-h-[46px] text-[15px] font-semibold text-white bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 rounded-xl transition-all whitespace-nowrap cursor-pointer disabled:opacity-65 shadow-xs"
            >
              {isSigningIn ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
              ) : (
                <GoogleIcon />
              )}
              <span>{isSigningIn ? 'Connecting...' : 'Continue with Gmail'}</span>
            </motion.button>
          )}

          <PWAInstallButton variant="login" className="mt-3 w-full" />
          <AndroidApkDownloadButton variant="login" className="mt-2.5 w-full" />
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
              className="mt-4 w-full text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-2.5 text-left leading-relaxed"
            >
              <p>{errorMessage}</p>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="w-full mt-6 pt-4 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center justify-center gap-4 flex-wrap">
          <button
            type="button"
            onClick={() => setIsAboutOpen(true)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#5C434B] dark:text-zinc-300 hover:text-[#1C1014] dark:hover:text-white hover:underline underline-offset-4 cursor-pointer"
          >
            <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>About OneWall</span>
          </button>

          <span className="text-black/20 dark:text-white/25" aria-hidden="true">•</span>

          <a
            href={DISCORD_SERVER_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#881337] hover:underline underline-offset-4"
          >
            <DiscordIcon className="w-3.5 h-3.5 shrink-0" />
            <span>Join Discord Server</span>
            <ExternalLink className="w-3 h-3 opacity-80" aria-hidden="true" />
          </a>
        </div>
      </div>

      <LegalPagesModal
        isOpen={isAboutOpen}
        initialTab="about"
        onClose={() => setIsAboutOpen(false)}
      />
    </motion.main>
  );
}
