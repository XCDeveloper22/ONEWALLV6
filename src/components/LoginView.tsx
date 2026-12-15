import {
  ArrowLeft,
  Ban,
  ChevronDown,
  ExternalLink,
  EyeOff,
  Flag,
  Globe,
  HelpCircle,
  Home,
  Layers,
  Loader2,
  MessageCircle,
  Moon,
  Phone,
  Radio,
  Search,
  Store,
  Sun,
  Video,
  Vote,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type MouseEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useViewport } from '../hooks/useViewport';
import { DISCORD_SERVER_URL } from '../lib/identity';
import {
  LOGIN_PATH,
  navigateAppUrl,
  SIGNUP_PATH,
  syncCleanUrl,
} from '../lib/router';
import { PUBLIC_PRIMARY_NAV_LINKS } from '../lib/seoConfig';
import { useGovernanceState, useThemeMode } from '../services/moderationService';
import { INITIAL_OAUTH_URL_FLAGS, supabase } from '../supabaseClient';
import { AndroidApkDownloadButton } from './AndroidApkDownloadButton';
import { DiscordIcon } from './DiscordIcon';
import { OnewallLogo } from './OnewallLogo';
import { PublicSiteFooter } from './PublicSiteFooter';
import { PWAInstallButton } from './PWAInstallButton';

interface LoginViewProps {
  initialError?: string | null;
  initialAuthMode?: 'signup' | 'login' | null;
  onNavigatePath?: (path: string) => void;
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

interface DirectorySpaceItem {
  id: string;
  name: string;
  code: string;
  meta: string;
  targetSection: 'feed' | 'features' | 'spotlight' | 'faq';
}

const ONEWALL_DIRECTORY_SPACES: ReadonlyArray<DirectorySpaceItem> = [
  {
    id: 'feed',
    name: 'Community Feed & Stories',
    code: 'WALL · 24H STORIES',
    meta: 'Public & Anon',
    targetSection: 'features',
  },
  {
    id: 'messenger',
    name: 'Messenger DMs & World Chat',
    code: 'REAL-TIME CHAT · CALLS',
    meta: 'Live sync',
    targetSection: 'spotlight',
  },
  {
    id: 'websites',
    name: 'My Websites Hosting',
    code: 'SUBDOMAINS · STATIC & VITE',
    meta: 'Deploy live',
    targetSection: 'features',
  },
  {
    id: 'confessions',
    name: 'Anonymous Confessions',
    code: 'NUMBERED CAMPUS WALL',
    meta: 'Private mode',
    targetSection: 'feed',
  },
  {
    id: 'live',
    name: 'Live Streams & Audio',
    code: 'CAMERA · SCREEN · OBS',
    meta: 'Broadcast',
    targetSection: 'spotlight',
  },
  {
    id: 'polls',
    name: 'Community Polls & Votes',
    code: 'LIVE RESULTS',
    meta: 'Interactive',
    targetSection: 'feed',
  },
  {
    id: 'marketplace',
    name: 'Student Marketplace',
    code: 'BUY · SELL · TRADE',
    meta: 'Campus trade',
    targetSection: 'feed',
  },
  {
    id: 'groups',
    name: 'Study Circles & Groups',
    code: 'CLUBS · CLASSES',
    meta: 'Organize',
    targetSection: 'features',
  },
  {
    id: 'events',
    name: 'Campus Calendar & Events',
    code: 'RSVPS · SCHEDULES',
    meta: 'Upcoming',
    targetSection: 'features',
  },
  {
    id: 'tutoring',
    name: 'Peer Tutoring Board',
    code: 'STUDY HELP',
    meta: 'Verified peers',
    targetSection: 'features',
  },
  {
    id: 'lost-found',
    name: 'Lost & Found Desk',
    code: 'CAMPUS RECOVERY',
    meta: 'Alerts',
    targetSection: 'feed',
  },
  {
    id: 'games',
    name: 'Campus Games Hub',
    code: '2048 · TETRIS · SNAKE',
    meta: 'Break time',
    targetSection: 'features',
  },
];

interface CommunitySnippetCard {
  id: string;
  initials: string;
  accentBg: string;
  author: string;
  timeAndSpace: string;
  handle: string;
  body: string;
}

const COMMUNITY_PREVIEW_CARDS: ReadonlyArray<CommunitySnippetCard> = [
  {
    id: 'p1',
    initials: 'AR',
    accentBg: 'bg-[#881337] text-white',
    author: 'Aira Reyes',
    timeAndSpace: '6m · Wall',
    handle: '@aira.cs',
    body: 'Published our Software Engineering project showcase live on myteam.onewall.online in under a minute using drag-and-drop ZIP deploy!',
  },
  {
    id: 'p2',
    initials: 'AN',
    accentBg: 'bg-zinc-900 text-amber-300 border border-amber-400/30',
    author: 'Anonymous #418',
    timeAndSpace: '14m · Confessions',
    handle: '@anonymous',
    body: 'Shoutout to whoever left extra pens and sticky notes on the 3rd-floor library study table before finals week. You literally saved two of us today.',
  },
  {
    id: 'p3',
    initials: 'KM',
    accentBg: 'bg-emerald-700 text-white',
    author: 'Kenji Mendoza',
    timeAndSpace: '28m · Marketplace',
    handle: '@kenji.eng',
    body: 'Selling lightly used Casio fx-991EX scientific calculator plus bound Calculus 2 workbook — meet up near the main quad after 3 PM.',
  },
  {
    id: 'p4',
    initials: 'MS',
    accentBg: 'bg-rose-700 text-white',
    author: 'Mika Santos',
    timeAndSpace: '1h · World Chat',
    handle: '@mika.arch',
    body: 'Anyone up for a late-night Pomodoro study room in World Chat? Starting the live stream whiteboard review at 9:00 PM sharp.',
  },
];

type SpotlightMode = 'dm' | 'world' | 'anon';

const SPOTLIGHT_CONTENT: Record<
  SpotlightMode,
  {
    tabLabel: string;
    heading: string;
    description: string;
    roomTitle: string;
    roomStatus: string;
    messages: ReadonlyArray<{ sender: string; time: string; text: string; isOwn?: boolean }>;
  }
> = {
  dm: {
    tabLabel: 'Messenger DMs',
    heading: 'Keep the conversation kind.',
    description:
      'Private Messenger-style threads with read receipts, reactions, voice/video calls, and built-in mute, block, and report controls.',
    roomTitle: 'Study Partner',
    roomStatus: 'Active now · Messenger',
    messages: [
      { sender: 'Study Partner', time: '12:56 AM', text: 'Hey! Are you joining the Bio 102 review room?' },
      { sender: 'You', time: '12:57 AM', text: 'Yes! Just shared the flashcard deck in our chat.', isOwn: true },
      { sender: 'Study Partner', time: '12:57 AM', text: 'Awesome, hopping on audio call in 5 mins.' },
    ],
  },
  world: {
    tabLabel: 'World Chat',
    heading: 'Jump into live campus talk.',
    description:
      'One shared real-time room where students share quick questions, drop feed post cards, react to replies, and see who is active now.',
    roomTitle: 'World Chat',
    roomStatus: '48 active now',
    messages: [
      { sender: 'Liam C.', time: '8:14 PM', text: 'Has anyone seen the room change for Physics Lab tomorrow?' },
      { sender: 'You', time: '8:15 PM', text: 'Moved to Science Hall Rm 304 — posted the schedule on the Wall.', isOwn: true },
      { sender: 'Nadia P.', time: '8:15 PM', text: 'Thank you!! Saved me from walking across campus.' },
    ],
  },
  anon: {
    tabLabel: 'Anonymous Chat',
    heading: 'Talk privately with a codename.',
    description:
      'Switch to your pixel codename inside Anonymous Feed or Anonymous World Chat while keeping moderation and report safety tools visible.',
    roomTitle: 'Anonymous World Chat',
    roomStatus: 'Codename active · Safe mode',
    messages: [
      { sender: 'PixelFox #19', time: '10:02 PM', text: 'Honestly nervous about tomorrow’s thesis defense.' },
      { sender: 'You', time: '10:03 PM', text: 'You prepared for months — take a deep breath, you’ve got this.', isOwn: true },
      { sender: 'PixelFox #19', time: '10:03 PM', text: 'Appreciate the support, seriously needed that.' },
    ],
  },
};

interface FaqItem {
  id: string;
  question: string;
  answer: string;
  hasPolicyLinks?: boolean;
}

const FAQ_ITEMS: ReadonlyArray<FaqItem> = [
  {
    id: 'what-is-onewall',
    question: 'What is OneWall?',
    answer:
      'OneWall is a student and community hub combining a public and anonymous campus wall, 24h stories, Messenger-style direct messages, World Chat, live streams, study circles, and student website hosting. Read more in our ',
    hasPolicyLinks: true,
  },
  {
    id: 'sign-in',
    question: 'How do I join with my email account?',
    answer:
      'Click "Sign up" and choose "Continue with Google" to sign in securely with Google authentication. You can customize your display name, username, avatar, and privacy controls right after signing in.',
  },
  {
    id: 'anonymous-mode',
    question: 'Can I post or chat anonymously?',
    answer:
      'Yes. You can switch between Public Feed and Anonymous Mode with one tap, configure a custom codename, post numbered entries in Confessions, or join Anonymous World Chat while moderation rules still protect everyone.',
  },
  {
    id: 'websites-hosting',
    question: 'What can OneWall My Websites do?',
    answer:
      'Upload static HTML/CSS/JS folders or ZIP archives for React, Vite, and Vue sites to deploy them to an isolated subdomain or connect your own custom domain.',
  },
  {
    id: 'safety',
    question: 'How do reports, muting, and blocking work?',
    answer:
      'Every post, comment, and chat thread includes built-in report, mute, and block controls. Keyword filters, rate limits, and admin moderation keep campus conversations respectful and safe.',
  },
];

export function LoginView({
  initialError = null,
  initialAuthMode = null,
  onNavigatePath,
}: LoginViewProps) {
  const viewport = useViewport();
  const governance = useGovernanceState(false);
  const [theme, , toggleTheme] = useThemeMode();
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [oauthUrl, setOauthUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(
    () => initialError ?? getOAuthErrorFromUrl(),
  );
  const [authViewMode, setAuthViewMode] = useState<'signup' | 'login' | null>(() => {
    if (initialAuthMode) return initialAuthMode;
    return initialError ?? getOAuthErrorFromUrl() ? 'login' : null;
  });

  const [spaceQuery, setSpaceQuery] = useState('');
  const [showAllSpaces, setShowAllSpaces] = useState(false);
  const [spotlightMode, setSpotlightMode] = useState<SpotlightMode>('dm');
  const [openFaqId, setOpenFaqId] = useState<string | null>('what-is-onewall');

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const navigatePublicPath = (href: string) => {
    if (onNavigatePath) {
      onNavigatePath(href);
    } else {
      navigateAppUrl(href, 'push');
    }
  };

  const handleLinkClick = (event: MouseEvent<HTMLAnchorElement>, href: string) => {
    if (
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      event.button !== 0
    ) {
      return;
    }
    event.preventDefault();
    if (href === '/signup') {
      openAuthView('signup');
      return;
    }
    if (href === '/login') {
      openAuthView('login');
      return;
    }
    if (href === '/') {
      closeAuthView();
      return;
    }
    navigatePublicPath(href);
  };

  const openAuthView = (mode: 'signup' | 'login') => {
    setAuthViewMode(mode);
    const targetPath = mode === 'signup' ? SIGNUP_PATH : LOGIN_PATH;
    if (onNavigatePath) {
      onNavigatePath(targetPath);
    } else if (!INITIAL_OAUTH_URL_FLAGS.hasAuthCallback) {
      syncCleanUrl(targetPath, 'push');
    }
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  };

  const closeAuthView = () => {
    setAuthViewMode(null);
    if (onNavigatePath) {
      onNavigatePath('/');
    } else if (!INITIAL_OAUTH_URL_FLAGS.hasAuthCallback) {
      syncCleanUrl('/', 'push');
    }
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  };

  useEffect(() => {
    if (initialAuthMode !== undefined) {
      setAuthViewMode((prev) => {
        if (initialAuthMode !== null) return initialAuthMode;
        if (errorMessage) return prev;
        return null;
      });
    }
  }, [initialAuthMode, errorMessage]);

  useEffect(() => {
    if (!authViewMode) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeAuthView();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [authViewMode]);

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

  const filteredSpaces = useMemo(() => {
    const q = spaceQuery.trim().toLowerCase();
    const list = q
      ? ONEWALL_DIRECTORY_SPACES.filter(
          (item) =>
            item.name.toLowerCase().includes(q) ||
            item.code.toLowerCase().includes(q) ||
            item.meta.toLowerCase().includes(q),
        )
      : ONEWALL_DIRECTORY_SPACES;

    return q || showAllSpaces ? list : list.slice(0, 5);
  }, [spaceQuery, showAllSpaces]);

  const scrollToSection = (sectionId: string) => {
    const container = scrollContainerRef.current;
    const target = document.getElementById(sectionId);
    if (!target) return;
    if (container) {
      const top =
        target.getBoundingClientRect().top -
        container.getBoundingClientRect().top +
        container.scrollTop -
        20;
      container.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    } else {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const activeSpotlight = SPOTLIGHT_CONTENT[spotlightMode];

  const renderPrimaryAuthButton = (
    sizeClass = 'px-5 py-2.5 min-h-[44px]',
    mode: 'signup' | 'login' = 'signup',
  ) => (
    <a
      href={mode === 'signup' ? SIGNUP_PATH : LOGIN_PATH}
      onClick={(e) => handleLinkClick(e, mode === 'signup' ? SIGNUP_PATH : LOGIN_PATH)}
      className={`inline-flex items-center justify-center gap-2 ${sizeClass} rounded-xl text-sm font-bold text-white bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 transition-all whitespace-nowrap shadow-sm shadow-[#881337]/25 cursor-pointer`}
    >
      <span>{mode === 'signup' ? 'Sign up' : 'Log in'}</span>
    </a>
  );

  const renderGoogleOAuthButton = (label: string) => {
    const baseClasses =
      'w-full inline-flex items-center justify-center gap-3 px-5 py-3 min-h-[48px] rounded-xl text-sm font-bold bg-[#F8FAFC] hover:bg-[#F1F5F9] dark:bg-white dark:hover:bg-zinc-100 text-[#1C1014] border border-black/[0.14] dark:border-transparent transition-colors whitespace-nowrap shadow-xs cursor-pointer disabled:opacity-65';

    if (isInIframe && oauthUrl) {
      return (
        <a
          href={oauthUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={baseClasses}
        >
          <GoogleIcon />
          <span>{label}</span>
        </a>
      );
    }

    return (
      <button
        type="button"
        onClick={() => void handleDirectSignIn()}
        disabled={isSigningIn}
        aria-busy={isSigningIn}
        className={baseClasses}
      >
        {isSigningIn ? (
          <Loader2 className="w-4 h-4 animate-spin shrink-0 text-[#881337]" aria-hidden="true" />
        ) : (
          <GoogleIcon />
        )}
        <span>{isSigningIn ? 'Connecting...' : label}</span>
      </button>
    );
  };

  if (authViewMode !== null) {
    const isSignupMode = authViewMode === 'signup';
    return (
      <motion.div
        ref={scrollContainerRef}
        key="auth-gate-view"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        style={{ height: `${viewport.visualHeight}px` }}
        className="relative w-full bg-[#F8FAFC] dark:bg-[#07090F] text-[#1C1014] dark:text-[#F1F5F9] overflow-x-hidden overflow-y-auto overscroll-y-contain flex flex-col"
      >
        {/* Minimal Auth Top Bar */}
        <header className="w-full px-4 sm:px-6 pt-safe">
          <div className="max-w-[1120px] mx-auto h-14 flex items-center justify-between gap-4">
            <a
              href="/"
              onClick={(e) => handleLinkClick(e, '/')}
              className="inline-flex items-center gap-2 px-3 py-2 min-h-[40px] rounded-xl text-xs sm:text-sm font-semibold text-[#5C434B] dark:text-zinc-300 hover:text-[#1C1014] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Back</span>
            </a>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="w-10 h-10 min-w-[40px] min-h-[40px] rounded-xl text-[#5C434B] dark:text-zinc-300 hover:text-[#1C1014] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.06] inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="w-[18px] h-[18px]" aria-hidden="true" />
              ) : (
                <Moon className="w-[18px] h-[18px]" aria-hidden="true" />
              )}
            </button>
          </div>
        </header>

        {/* Centered Auth Card */}
        <main className="flex-1 flex flex-col items-center justify-center px-4 pb-12 pt-4">
          <div className="w-full max-w-[440px]">
            {/* Primary Card */}
            <div className="rounded-2xl bg-white dark:bg-[#0D1017] border border-black/[0.08] dark:border-white/[0.1] p-6 sm:p-8 shadow-[0_14px_40px_-14px_rgba(28,16,20,0.12)] dark:shadow-[0_22px_50px_-14px_rgba(0,0,0,0.65)] space-y-6">
              {/* Brand & Heading */}
              <div className="flex flex-col items-center text-center space-y-3">
                <OnewallLogo size="md" showWordmark={true} />
                <div className="space-y-1.5">
                  <h1 className="font-serif text-2xl font-extrabold tracking-tight text-[#1C1014] dark:text-white leading-tight">
                    {isSignupMode ? 'Create your OneWall account' : 'Log in to OneWall'}
                  </h1>
                  <p className="text-sm text-[#5C434B] dark:text-zinc-400 leading-relaxed max-w-[34ch] mx-auto">
                    {isSignupMode
                      ? 'Join your student community with Google — no password required.'
                      : 'Sign back in quickly with your Google account.'}
                  </p>
                </div>
              </div>

              {/* Auth Action */}
              <div className="pt-5 border-t border-black/[0.07] dark:border-white/[0.08] space-y-3.5">
                {isSignupMode && !governance.accessControl.allowNewSignups ? (
                  <div className="rounded-xl bg-amber-500/12 border border-amber-500/30 px-4 py-3.5 text-left space-y-2">
                    <p className="text-xs font-bold text-amber-800 dark:text-amber-300">
                      Sign-ups Temporarily Paused
                    </p>
                    <p className="text-xs text-[#5C434B] dark:text-zinc-300 leading-relaxed">
                      {governance.accessControl.signupsPausedMessage}
                    </p>
                    <button
                      type="button"
                      onClick={() => openAuthView('login')}
                      className="text-xs font-bold text-[#881337] dark:text-rose-300 underline underline-offset-4 cursor-pointer"
                    >
                      Already have an account? Log in
                    </button>
                  </div>
                ) : (
                  renderGoogleOAuthButton('Continue with Google')
                )}

                <AnimatePresence>
                  {errorMessage && (
                    <motion.div
                      key="auth-gate-error"
                      role="alert"
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.16 }}
                      className="w-full text-xs text-red-700 dark:text-red-200 bg-red-500/10 dark:bg-red-500/15 border border-red-500/25 rounded-xl px-3.5 py-2.5 text-left leading-relaxed"
                    >
                      <p>{errorMessage}</p>
                    </motion.div>
                  )}
                </AnimatePresence>

                <p className="text-center text-xs text-[#5C434B] dark:text-zinc-400">
                  {isSignupMode ? 'Already have an account?' : 'New to OneWall?'}{' '}
                  <button
                    type="button"
                    onClick={() => openAuthView(isSignupMode ? 'login' : 'signup')}
                    className="font-semibold text-[#881337] dark:text-rose-300 hover:underline underline-offset-4 cursor-pointer"
                  >
                    {isSignupMode ? 'Log in' : 'Sign up'}
                  </button>
                </p>
              </div>

              {/* Terms Footer */}
              <p className="pt-4 border-t border-black/[0.06] dark:border-white/[0.08] text-center text-xs text-[#6B5058] dark:text-zinc-400 leading-relaxed">
                By continuing, you agree to our{' '}
                <a
                  href="/terms"
                  onClick={(e) => handleLinkClick(e, '/terms')}
                  className="font-semibold text-[#1C1014] dark:text-zinc-200 hover:underline underline-offset-4"
                >
                  Terms
                </a>{' '}
                and{' '}
                <a
                  href="/privacy"
                  onClick={(e) => handleLinkClick(e, '/privacy')}
                  className="font-semibold text-[#1C1014] dark:text-zinc-200 hover:underline underline-offset-4"
                >
                  Privacy Policy
                </a>
                .
              </p>
            </div>
          </div>
        </main>
      </motion.div>
    );
  }

  return (
    <motion.div
      ref={scrollContainerRef}
      key="login-view"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      style={{ height: `${viewport.visualHeight}px` }}
      className="relative w-full bg-[#F8FAFC] dark:bg-[#07090F] text-[#1C1014] dark:text-[#F1F5F9] overflow-x-hidden overflow-y-auto overscroll-y-contain"
    >
      {/* Desktop Left Vertical Navigation Rail */}
      <aside
        aria-label="Quick navigation"
        className="hidden md:flex fixed left-0 top-0 bottom-0 w-16 z-30 flex-col items-center justify-between py-5 bg-[#F8FAFC]/90 dark:bg-[#07090F]/90 backdrop-blur-md border-r border-black/[0.08] dark:border-white/[0.08]"
      >
        <div className="flex flex-col items-center gap-5">
          <button
            type="button"
            onClick={() => scrollToSection('landing-hero')}
            aria-label="ONEWALL Home"
            className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <img
              src="/onewallnewlogo.png?v=6"
              alt="ONEWALL"
              className="w-7 h-7 rounded-[7px] object-contain"
            />
          </button>

          <nav className="flex flex-col items-center gap-2" aria-label="Landing sections">
            <a
              href="#landing-hero"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('landing-hero');
              }}
              title="Home"
              aria-label="Jump to Home"
              className="w-10 h-10 rounded-xl bg-black/[0.06] dark:bg-white/[0.08] text-[#881337] dark:text-rose-300 flex items-center justify-center transition-colors cursor-pointer"
            >
              <Home className="w-[18px] h-[18px]" aria-hidden="true" />
            </a>
            <a
              href="#landing-features"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('landing-features');
              }}
              title="Features"
              aria-label="Jump to Features"
              className="w-10 h-10 rounded-xl text-[#5C434B] dark:text-zinc-400 hover:text-[#1C1014] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.06] flex items-center justify-center transition-colors cursor-pointer"
            >
              <Layers className="w-[18px] h-[18px]" aria-hidden="true" />
            </a>
            <a
              href="#landing-spotlight"
              onClick={(e) => {
                e.preventDefault();
                scrollToSection('landing-spotlight');
              }}
              title="Chat & Live"
              aria-label="Jump to Chat & Live"
              className="w-10 h-10 rounded-xl text-[#5C434B] dark:text-zinc-400 hover:text-[#1C1014] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.06] flex items-center justify-center transition-colors cursor-pointer"
            >
              <MessageCircle className="w-[18px] h-[18px]" aria-hidden="true" />
            </a>
            <a
              href="/help"
              onClick={(e) => handleLinkClick(e, '/help')}
              title="Help Center"
              aria-label="OneWall Help Center"
              className="w-10 h-10 rounded-xl text-[#5C434B] dark:text-zinc-400 hover:text-[#1C1014] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.06] flex items-center justify-center transition-colors cursor-pointer"
            >
              <HelpCircle className="w-[18px] h-[18px]" aria-hidden="true" />
            </a>
          </nav>
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          className="w-10 h-10 rounded-xl text-[#5C434B] dark:text-zinc-400 hover:text-[#1C1014] dark:hover:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.06] flex items-center justify-center transition-colors cursor-pointer"
        >
          {theme === 'dark' ? (
            <Sun className="w-[18px] h-[18px]" aria-hidden="true" />
          ) : (
            <Moon className="w-[18px] h-[18px]" aria-hidden="true" />
          )}
        </button>
      </aside>

      {/* Mobile Compact Top Header */}
      <header className="md:hidden sticky top-0 z-30 pt-safe bg-[#F8FAFC]/90 dark:bg-[#07090F]/90 backdrop-blur-md border-b border-black/[0.08] dark:border-white/[0.08]">
        <div className="h-[52px] px-4 flex items-center justify-between gap-3">
          <a href="/" onClick={(e) => handleLinkClick(e, '/')} aria-label="OneWall Home">
            <OnewallLogo size="sm" showWordmark={true} />
          </a>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="w-10 h-10 min-w-[44px] min-h-[44px] rounded-xl bg-black/[0.04] dark:bg-white/[0.06] text-[#1C1014] dark:text-zinc-200 inline-flex items-center justify-center cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
            <a
              href={LOGIN_PATH}
              onClick={(e) => handleLinkClick(e, LOGIN_PATH)}
              className="min-h-[38px] px-3.5 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-bold whitespace-nowrap inline-flex items-center"
            >
              Log in
            </a>
          </div>
        </div>
      </header>

      {/* Main Content Container (Offset for Desktop Left Rail) */}
      <div className="md:pl-16">
        {/* Crawlable Public Top Navigation Links Strip */}
        <nav
          aria-label="Primary navigation"
          className="border-b border-black/[0.06] dark:border-white/[0.07]"
        >
          <div className="max-w-[1120px] mx-auto px-4 sm:px-6 lg:px-8 h-11 flex items-center justify-between gap-4 text-xs font-medium text-[#5C434B] dark:text-zinc-300">
            <div className="flex items-center gap-5 overflow-x-auto no-scrollbar">
              {PUBLIC_PRIMARY_NAV_LINKS.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={(e) => handleLinkClick(e, link.href)}
                  className="whitespace-nowrap shrink-0 hover:text-[#1C1014] dark:hover:text-white hover:underline underline-offset-4"
                >
                  {link.label}
                </a>
              ))}
            </div>
            <div className="hidden md:flex items-center gap-4 shrink-0">
              <a
                href={LOGIN_PATH}
                onClick={(e) => handleLinkClick(e, LOGIN_PATH)}
                className="whitespace-nowrap hover:text-[#1C1014] dark:hover:text-white hover:underline underline-offset-4"
              >
                Log in
              </a>
              <a
                href={SIGNUP_PATH}
                onClick={(e) => handleLinkClick(e, SIGNUP_PATH)}
                className="whitespace-nowrap font-bold text-[#881337] dark:text-rose-300 hover:underline underline-offset-4"
              >
                Sign up
              </a>
            </div>
          </div>
        </nav>

        <div className="max-w-[1120px] mx-auto px-4 sm:px-6 lg:px-8">
          {governance.maintenance.enabled && (
            <div className="mt-5 rounded-xl bg-rose-500/12 border border-rose-500/25 px-4 py-3 flex items-center justify-between gap-3 text-xs">
              <p className="font-semibold text-rose-900 dark:text-rose-200">
                Maintenance Notice: {governance.maintenance.message}
              </p>
              <a
                href="/status"
                onClick={(e) => handleLinkClick(e, '/status')}
                className="font-bold text-[#881337] dark:text-rose-300 underline underline-offset-4 shrink-0"
              >
                Status
              </a>
            </div>
          )}

          {/* 1. HERO SPLIT SECTION */}
          <section
            id="landing-hero"
            className="pt-8 pb-12 sm:pt-14 sm:pb-16 lg:pt-20 lg:pb-20 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center"
          >
            {/* Left Copy & Auth CTAs */}
            <div
              className={`${
                governance.accessControl.allowPublicLandingDirectory
                  ? 'lg:col-span-6'
                  : 'lg:col-span-8 lg:col-start-3 lg:text-center lg:items-center lg:flex lg:flex-col'
              } space-y-5`}
            >
              <div className="inline-flex items-center">
                <OnewallLogo size="md" showWordmark={true} />
              </div>

              {governance.siteBranding.heroBadgeText && (
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#881337] dark:text-rose-300 tracking-wide">
                  <span className="w-5 h-[2px] rounded-full bg-[#881337] dark:bg-rose-400 shrink-0" aria-hidden="true" />
                  <span>{governance.siteBranding.heroBadgeText}</span>
                </div>
              )}

              <h1 className="font-serif text-[clamp(2.25rem,4.5vw,3.5rem)] font-extrabold tracking-[-0.025em] leading-[1.06] text-[#1C1014] dark:text-white text-balance">
                {governance.siteBranding.heroHeadline || 'A campus space for students.'}
              </h1>

              <p className="text-[15px] sm:text-base text-[#5C434B] dark:text-zinc-300 leading-relaxed max-w-[46ch]">
                {governance.siteBranding.heroSubheadline ||
                  'Post with your name or a codename, chat with your school in real time, and collaborate in study circles and campus projects.'}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {renderPrimaryAuthButton('px-5 py-3 min-h-[46px]')}
                <button
                  type="button"
                  onClick={() => scrollToSection('landing-features')}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[46px] rounded-xl text-sm font-semibold text-[#1C1014] dark:text-zinc-100 bg-white dark:bg-[#0F131D] border border-black/[0.12] dark:border-white/[0.14] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span>Explore features</span>
                </button>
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
                    className="w-full text-xs text-red-700 dark:text-red-200 bg-red-500/10 dark:bg-red-500/15 border border-red-500/25 rounded-xl px-4 py-2.5 text-left leading-relaxed"
                  >
                    <p>{errorMessage}</p>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Native App / Home Screen Install Links */}
              <div className="pt-1 flex flex-wrap items-center gap-2.5">
                <AndroidApkDownloadButton variant="login" className="w-auto" />
                <PWAInstallButton variant="login" className="w-auto" />
              </div>
            </div>

            {/* Right Interactive Spaces Directory Card */}
            {governance.accessControl.allowPublicLandingDirectory && (
              <div className="lg:col-span-6">
                <div className="rounded-2xl bg-white dark:bg-[#0D1017] border border-black/[0.08] dark:border-white/[0.1] p-4 sm:p-5 shadow-[0_10px_30px_-14px_rgba(28,16,20,0.1)] dark:shadow-[0_18px_40px_-14px_rgba(0,0,0,0.6)] space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[15px] font-bold text-[#1C1014] dark:text-white">
                    Find your space
                  </h2>
                  <span className="text-xs font-mono text-[#6B5058] dark:text-zinc-400 tabular-nums">
                    {ONEWALL_DIRECTORY_SPACES.length} hubs
                  </span>
                </div>

                <div className="relative">
                  <input
                    type="search"
                    value={spaceQuery}
                    onChange={(e) => setSpaceQuery(e.target.value)}
                    placeholder="Search spaces, feed, chat, websites..."
                    aria-label="Search ONEWALL spaces"
                    className="w-full pl-3.5 pr-10 py-2.5 min-h-[42px] text-[16px] md:text-sm rounded-xl bg-[#F8FAFC] dark:bg-[#07090F] border border-black/[0.1] dark:border-white/[0.12] focus:border-[#881337] dark:focus:border-rose-400 focus:outline-none text-[#1C1014] dark:text-zinc-100 placeholder:text-[#6B5058] dark:placeholder:text-zinc-500 transition-colors"
                  />
                  <Search
                    className="w-4 h-4 text-[#6B5058] dark:text-zinc-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                </div>

                <div className="rounded-xl border border-black/[0.08] dark:border-white/[0.09] divide-y divide-black/[0.06] dark:divide-white/[0.07] overflow-hidden bg-[#F8FAFC]/60 dark:bg-[#090B11]">
                  {filteredSpaces.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-[#6B5058] dark:text-zinc-400">
                      No matching spaces found for &ldquo;{spaceQuery}&rdquo;.
                    </div>
                  ) : (
                    filteredSpaces.map((space) => (
                      <button
                        key={space.id}
                        type="button"
                        onClick={() => scrollToSection(`landing-${space.targetSection}`)}
                        className="w-full px-3.5 py-2.5 min-h-[48px] flex items-center justify-between gap-3 text-left hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-[13px] sm:text-sm font-semibold text-[#1C1014] dark:text-zinc-100 truncate">
                            {space.name}
                          </p>
                          <p className="text-[11px] font-mono text-[#6B5058] dark:text-zinc-400 truncate mt-0.5">
                            {space.code}
                          </p>
                        </div>
                        <span className="text-xs font-medium text-[#6B5058] dark:text-zinc-400 shrink-0 whitespace-nowrap">
                          {space.meta}
                        </span>
                      </button>
                    ))
                  )}
                </div>

                <div className="pt-0.5 space-y-1.5 text-xs">
                  {!spaceQuery.trim() && (
                    <button
                      type="button"
                      onClick={() => setShowAllSpaces((prev) => !prev)}
                      className="font-semibold text-[#1C1014] dark:text-zinc-200 underline underline-offset-4 hover:text-[#881337] dark:hover:text-rose-300 cursor-pointer"
                    >
                      {showAllSpaces
                        ? 'Show top 5 spaces'
                        : `Show all ${ONEWALL_DIRECTORY_SPACES.length} spaces`}
                    </button>
                  )}
                  <p className="text-[#5C434B] dark:text-zinc-400">
                    Ready to join your school?{' '}
                    <a
                      href={LOGIN_PATH}
                      onClick={(e) => handleLinkClick(e, LOGIN_PATH)}
                      className="font-semibold text-[#1C1014] dark:text-zinc-200 underline underline-offset-4 hover:text-[#881337] dark:hover:text-rose-300"
                    >
                      Log in with Google
                    </a>
                    .
                  </p>
                </div>
              </div>
              </div>
            )}
          </section>

          {/* 2. COMMUNITY PREVIEW STRIP */}
          {governance.accessControl.allowPublicLandingDirectory && (
            <section
              id="landing-feed"
              className="pb-12 sm:pb-16 space-y-5"
            >
              <div className="space-y-1.5">
                <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#1C1014] dark:text-white">
                  What you can do on OneWall
                </h2>
                <p className="text-sm text-[#5C434B] dark:text-zinc-400 max-w-2xl leading-relaxed">
                  Post your thoughts, discover 24h stories, join school chats, and connect with students publicly or with your codename.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                {COMMUNITY_PREVIEW_CARDS.map((card) => (
                  <article
                    key={card.id}
                    className="rounded-2xl bg-white dark:bg-[#0D1017] border border-black/[0.08] dark:border-white/[0.1] p-4 flex flex-col gap-3 shadow-[0_6px_20px_-12px_rgba(28,16,20,0.08)] dark:shadow-[0_10px_28px_-14px_rgba(0,0,0,0.5)] hover:border-black/[0.14] dark:hover:border-white/[0.16] transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${card.accentBg}`}
                      >
                        {card.initials}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-xs min-w-0">
                          <span className="font-bold text-[#1C1014] dark:text-white truncate">
                            {card.author}
                          </span>
                          <span className="text-[#6B5058] dark:text-zinc-400 shrink-0 tabular-nums">
                            {card.timeAndSpace}
                          </span>
                        </div>
                        <p className="text-[11px] font-mono text-[#6B5058] dark:text-zinc-400 truncate">
                          {card.handle}
                        </p>
                      </div>
                    </div>
                    <p className="text-[13px] text-[#2D141B] dark:text-zinc-200 leading-relaxed">
                      {card.body}
                    </p>
                  </article>
                ))}
              </div>
            </section>
          )}

          <hr className="border-black/[0.08] dark:border-white/[0.08]" />

          {/* 3. MAIN FEATURES (3-Column Showcase Cards with Built-In UI Previews) */}
          <section
            id="landing-features"
            className="py-12 sm:py-16 space-y-7"
          >
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-semibold text-[#881337] dark:text-rose-400">
                Main Features
              </p>
              <h2 className="font-serif text-2xl sm:text-4xl font-extrabold tracking-[-0.02em] text-[#1C1014] dark:text-white">
                The feed and composer built for campus talk.
              </h2>
              <p className="text-sm sm:text-base text-[#5C434B] dark:text-zinc-400 leading-relaxed">
                OneWall keeps your feed, anonymous spaces, and student project hosting together in one responsive flow.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Feature Card 1: Post Feed */}
              <div className="rounded-2xl bg-white dark:bg-[#0D1017] border border-black/[0.08] dark:border-white/[0.1] p-5 shadow-[0_8px_24px_-12px_rgba(28,16,20,0.08)] dark:shadow-[0_14px_32px_-14px_rgba(0,0,0,0.5)] flex flex-col justify-between gap-5">
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[#881337] dark:text-rose-400">
                    Post Feed
                  </p>
                  <h3 className="text-lg font-bold text-[#1C1014] dark:text-white">
                    Campus posts with replies.
                  </h3>
                  <p className="text-xs sm:text-[13px] text-[#5C434B] dark:text-zinc-400 leading-relaxed">
                    Read trending posts, 24h stories, reactions, and nested comment threads across your community.
                  </p>
                </div>

                {/* Built-in UI Preview Frame */}
                <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#07090F] border border-black/[0.08] dark:border-white/[0.09] p-3.5 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-full bg-[#881337] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                      MC
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#1C1014] dark:text-white truncate">
                        marco · 1h · Public Wall
                      </p>
                      <p className="text-[10px] font-mono text-[#6B5058] dark:text-zinc-400">
                        @marco.dev
                      </p>
                    </div>
                  </div>
                  <p className="text-xs text-[#2D141B] dark:text-zinc-300 leading-relaxed">
                    Anyone else heading to the student tech mixer at the auditorium later?
                  </p>
                  <div className="pt-1 border-t border-black/[0.06] dark:border-white/[0.07] flex items-center gap-4 text-[11px] text-[#5C434B] dark:text-zinc-400 font-mono tabular-nums">
                    <span>♥ 24 likes</span>
                    <span>💬 8 replies</span>
                    <span>↗ Share</span>
                  </div>
                </div>
              </div>

              {/* Feature Card 2: Public & Anonymous Composer */}
              <div className="rounded-2xl bg-white dark:bg-[#0D1017] border border-black/[0.08] dark:border-white/[0.1] p-5 shadow-[0_8px_24px_-12px_rgba(28,16,20,0.08)] dark:shadow-[0_14px_32px_-14px_rgba(0,0,0,0.5)] flex flex-col justify-between gap-5">
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[#881337] dark:text-rose-400">
                    Campus Composer
                  </p>
                  <h3 className="text-lg font-bold text-[#1C1014] dark:text-white">
                    Post publicly or go anonymous.
                  </h3>
                  <p className="text-xs sm:text-[13px] text-[#5C434B] dark:text-zinc-400 leading-relaxed">
                    Share media, @mentions, link previews, or switch to Anonymous Mode anytime from the same feed.
                  </p>
                </div>

                {/* Built-in UI Preview Frame */}
                <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#07090F] border border-black/[0.08] dark:border-white/[0.09] p-3.5 space-y-2.5">
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-black/[0.04] dark:bg-white/[0.05] text-[11px] font-semibold">
                    <span className="py-1 text-center rounded-md bg-[#881337] text-white">
                      Public Feed
                    </span>
                    <span className="py-1 text-center rounded-md text-[#5C434B] dark:text-zinc-400">
                      Anonymous
                    </span>
                  </div>
                  <div className="rounded-lg bg-white dark:bg-[#0D1017] border border-black/[0.08] dark:border-white/[0.08] px-3 py-2 text-xs text-[#6B5058] dark:text-zinc-400">
                    What&apos;s happening on campus today?
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[#5C434B] dark:text-zinc-400">
                    <span>Photo · Poll · Draft</span>
                    <span className="px-2.5 py-1 rounded-md bg-[#881337] text-white font-semibold">
                      Post
                    </span>
                  </div>
                </div>
              </div>

              {/* Feature Card 3: My Websites Hosting */}
              <div className="rounded-2xl bg-white dark:bg-[#0D1017] border border-black/[0.08] dark:border-white/[0.1] p-5 shadow-[0_8px_24px_-12px_rgba(28,16,20,0.08)] dark:shadow-[0_14px_32px_-14px_rgba(0,0,0,0.5)] flex flex-col justify-between gap-5">
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[#881337] dark:text-rose-400">
                    My Websites
                  </p>
                  <h3 className="text-lg font-bold text-[#1C1014] dark:text-white">
                    Ship campus projects online.
                  </h3>
                  <p className="text-xs sm:text-[13px] text-[#5C434B] dark:text-zinc-400 leading-relaxed">
                    Drop ZIP archives or HTML, CSS, JS, and Vite bundles to publish live with rollback and domain controls.
                  </p>
                </div>

                {/* Built-in UI Preview Frame */}
                <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#07090F] border border-black/[0.08] dark:border-white/[0.09] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold">
                    <span className="inline-flex items-center gap-1.5 text-[#881337] dark:text-rose-300">
                      <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>portfolio-site.zip</span>
                    </span>
                    <span className="font-mono text-emerald-600 dark:text-emerald-400">Published</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 text-[10px] font-semibold text-center">
                    <span className="py-1.5 rounded-md bg-[#881337]/12 text-[#881337] dark:bg-rose-500/20 dark:text-rose-300">
                      Live URL
                    </span>
                    <span className="py-1.5 rounded-md bg-black/[0.04] dark:bg-white/[0.05] text-[#5C434B] dark:text-zinc-300">
                      History
                    </span>
                    <span className="py-1.5 rounded-md bg-black/[0.04] dark:bg-white/[0.05] text-[#5C434B] dark:text-zinc-300">
                      Domains
                    </span>
                  </div>
                  <p className="text-[11px] text-[#5C434B] dark:text-zinc-400 leading-snug">
                    14 assets deployed · Instant preview &amp; custom domain routing.
                  </p>
                </div>
              </div>
            </div>
          </section>

          <hr className="border-black/[0.08] dark:border-white/[0.08]" />

          {/* 4. CHAT SPOTLIGHT SECTION (Split Header + Bento Spotlight with Phone Preview) */}
          <section
            id="landing-spotlight"
            className="py-12 sm:py-16 space-y-7"
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
              <div className="lg:col-span-6 space-y-2">
                <p className="text-xs font-semibold text-[#881337] dark:text-rose-400">
                  Chat Features
                </p>
                <h2 className="font-serif text-2xl sm:text-4xl font-extrabold tracking-[-0.02em] text-[#1C1014] dark:text-white leading-[1.1]">
                  Message 1-on-1, join World Chat, or talk anonymously.
                </h2>
              </div>
              <p className="lg:col-span-6 text-sm sm:text-base text-[#5C434B] dark:text-zinc-400 leading-relaxed">
                OneWall gives students multiple ways to connect: Messenger-style private chats with voice &amp; video calls, a shared World Chat room, and safe codename discussions.
              </p>
            </div>

            <div className="rounded-2xl bg-white dark:bg-[#0D1017] border border-black/[0.08] dark:border-white/[0.1] p-5 sm:p-8 shadow-[0_8px_24px_-12px_rgba(28,16,20,0.08)] dark:shadow-[0_14px_32px_-14px_rgba(0,0,0,0.5)] grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              {/* Left Spotlight Controls */}
              <div className="lg:col-span-7 space-y-5">
                <div className="space-y-2.5">
                  <p className="text-xs font-semibold text-[#881337] dark:text-rose-400">
                    Spotlight
                  </p>
                  <h3 className="font-serif text-2xl sm:text-3xl font-extrabold tracking-tight text-[#1C1014] dark:text-white">
                    {activeSpotlight.heading}
                  </h3>
                  <p className="text-sm text-[#5C434B] dark:text-zinc-300 leading-relaxed max-w-lg">
                    {activeSpotlight.description}
                  </p>
                </div>

                {/* Interactive Mode Tabs (Switch Mobile Chat Preview) */}
                <div
                  role="tablist"
                  aria-label="Preview chat experience"
                  className="flex flex-wrap items-center gap-2"
                >
                  {(Object.keys(SPOTLIGHT_CONTENT) as SpotlightMode[]).map((modeKey) => {
                    const isSelected = spotlightMode === modeKey;
                    return (
                      <button
                        key={modeKey}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        onClick={() => setSpotlightMode(modeKey)}
                        className={`px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          isSelected
                            ? 'bg-[#881337] text-white shadow-xs'
                            : 'bg-[#F8FAFC] dark:bg-[#131823] text-[#5C434B] dark:text-zinc-300 border border-black/[0.08] dark:border-white/[0.1] hover:text-[#1C1014] dark:hover:text-white'
                        }`}
                      >
                        {SPOTLIGHT_CONTENT[modeKey].tabLabel}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right Phone Chat Frame Preview */}
              <div className="lg:col-span-5 flex justify-center lg:justify-end">
                <div className="w-full max-w-[310px] rounded-[26px] bg-[#FCF9FA] dark:bg-[#07090F] border border-black/[0.12] dark:border-white/[0.15] shadow-lg overflow-hidden">
                  {/* Mock Messenger Header */}
                  <div className="px-3.5 py-2.5 border-b border-black/[0.07] dark:border-white/[0.09] bg-white dark:bg-[#0D1017] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-full bg-gradient-to-br from-[#580B1F] via-[#881337] to-[#9F1239] text-white flex items-center justify-center shrink-0">
                        <img
                          src="/onewallnewlogo.png?v=6"
                          alt=""
                          className="w-4 h-4 object-contain"
                        />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#1C1014] dark:text-white truncate">
                          {activeSpotlight.roomTitle}
                        </p>
                        <p className="text-[10px] text-[#5C434B] dark:text-zinc-400 truncate">
                          {activeSpotlight.roomStatus}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 text-[#881337] dark:text-rose-300 shrink-0">
                      <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                      <Video className="w-3.5 h-3.5" aria-hidden="true" />
                      <Flag className="w-3.5 h-3.5" aria-hidden="true" />
                      <Ban className="w-3.5 h-3.5" aria-hidden="true" />
                    </div>
                  </div>

                  {/* Mock Chat Thread */}
                  <div className="p-3.5 space-y-2.5 min-h-[250px] flex flex-col justify-end">
                    <div className="text-center pb-2">
                      <span className="w-11 h-11 mx-auto rounded-full bg-[#881337]/10 dark:bg-rose-500/15 flex items-center justify-center mb-1.5">
                        <img
                          src="/onewallnewlogo.png?v=6"
                          alt=""
                          className="w-6 h-6 object-contain"
                        />
                      </span>
                      <p className="text-xs font-bold text-[#1C1014] dark:text-white">ONEWALL</p>
                      <p className="text-[10px] text-[#6B5058] dark:text-zinc-400">
                        Keep campus conversations respectful and kind.
                      </p>
                    </div>

                    <p className="text-[10px] font-mono text-center text-[#7A626A] dark:text-zinc-500">
                      TODAY
                    </p>

                    {activeSpotlight.messages.map((m, idx) => (
                      <div
                        key={idx}
                        className={`flex flex-col ${m.isOwn ? 'items-end' : 'items-start'}`}
                      >
                        <div className="flex items-center gap-1.5 text-[10px] text-[#6B5058] dark:text-zinc-400 mb-0.5 px-1">
                          <span className="font-semibold">{m.sender}</span>
                          <span className="tabular-nums">{m.time}</span>
                        </div>
                        <div
                          className={`max-w-[85%] px-3 py-2 rounded-2xl text-xs leading-relaxed ${
                            m.isOwn
                              ? 'bg-gradient-to-br from-[#6B0F2B] via-[#881337] to-[#9F1239] text-white'
                              : 'bg-white dark:bg-[#131823] border border-black/[0.08] dark:border-white/[0.1] text-[#1C1014] dark:text-zinc-100'
                          }`}
                        >
                          {m.text}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* 5. EXTRA CAPABILITIES SUMMARY ROW */}
          <section className="pb-12 sm:pb-16 grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              {
                icon: Radio,
                title: 'Live Streams',
                desc: 'Stream from phone, screen, or OBS Studio.',
              },
              {
                icon: EyeOff,
                title: 'Confessions',
                desc: 'Numbered anonymous wall with replies.',
              },
              {
                icon: Vote,
                title: 'Live Polls',
                desc: 'Vote and see real-time campus tallies.',
              },
              {
                icon: Store,
                title: 'Marketplace & Games',
                desc: 'Campus listings, Lost & Found, and arcade.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl bg-white dark:bg-[#0D1017] border border-black/[0.08] dark:border-white/[0.1] p-4 space-y-2"
                >
                  <div className="w-8 h-8 rounded-lg bg-[#881337]/10 dark:bg-rose-500/15 text-[#881337] dark:text-rose-300 flex items-center justify-center">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-bold text-[#1C1014] dark:text-white">{item.title}</p>
                  <p className="text-xs text-[#5C434B] dark:text-zinc-400 leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </section>

          {/* 6. FAQ ACCORDION */}
          <section id="landing-faq" className="pb-10">
            <div className="rounded-2xl bg-white dark:bg-[#0D1017] border border-black/[0.08] dark:border-white/[0.1] p-5 sm:p-6 shadow-[0_8px_24px_-12px_rgba(28,16,20,0.08)] dark:shadow-[0_14px_32px_-14px_rgba(0,0,0,0.5)]">
              <p className="text-xs font-semibold text-[#6B5058] dark:text-zinc-400 mb-3">
                Frequently asked questions
              </p>

              <div className="divide-y divide-black/[0.07] dark:divide-white/[0.08]">
                {FAQ_ITEMS.map((item, index) => {
                  const isOpen = openFaqId === item.id;
                  return (
                    <div key={item.id} className="py-3 first:pt-1 last:pb-1">
                      <button
                        type="button"
                        onClick={() => setOpenFaqId(isOpen ? null : item.id)}
                        aria-expanded={isOpen}
                        className="w-full py-1.5 flex items-center justify-between gap-4 text-left cursor-pointer group"
                      >
                        <span className="text-sm sm:text-[15px] font-bold text-[#1C1014] dark:text-white group-hover:text-[#881337] dark:group-hover:text-rose-300 transition-colors">
                          {index + 1}. {item.question}
                        </span>
                        <ChevronDown
                          className={`w-4 h-4 text-[#6B5058] dark:text-zinc-400 shrink-0 transition-transform duration-150 ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                          aria-hidden="true"
                        />
                      </button>

                      {isOpen && (
                        <div className="pt-2 pb-1 pr-6 text-xs sm:text-sm text-[#5C434B] dark:text-zinc-300 leading-relaxed">
                          <span>{item.answer}</span>
                          {item.hasPolicyLinks && (
                            <>
                              <a
                                href="/about"
                                onClick={(e) => handleLinkClick(e, '/about')}
                                className="font-semibold text-[#1C1014] dark:text-white underline underline-offset-4 hover:text-[#881337] dark:hover:text-rose-300"
                              >
                                About OneWall
                              </a>
                              <span>. For community rules, view our </span>
                              <a
                                href="/guidelines"
                                onClick={(e) => handleLinkClick(e, '/guidelines')}
                                className="font-semibold text-[#1C1014] dark:text-white underline underline-offset-4 hover:text-[#881337] dark:hover:text-rose-300"
                              >
                                Community Guidelines
                              </a>
                              <span>.</span>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 7. BOTTOM JOIN CTA BOX */}
          <section className="pb-12">
            <div className="rounded-2xl bg-white dark:bg-[#0D1017] border border-black/[0.08] dark:border-white/[0.1] px-5 py-8 sm:py-10 text-center space-y-5 shadow-[0_8px_24px_-12px_rgba(28,16,20,0.08)] dark:shadow-[0_14px_32px_-14px_rgba(0,0,0,0.5)]">
              <h2 className="font-serif text-2xl sm:text-3xl font-extrabold tracking-tight text-[#1C1014] dark:text-white">
                Join your campus on OneWall.
              </h2>

              <div className="flex flex-wrap items-center justify-center gap-3">
                {renderPrimaryAuthButton('px-5 py-2.5 min-h-[44px]', 'signup')}
                <a
                  href={DISCORD_SERVER_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold text-[#1C1014] dark:text-zinc-100 bg-[#F8FAFC] dark:bg-[#131823] border border-black/[0.1] dark:border-white/[0.12] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap"
                >
                  <DiscordIcon className="w-4 h-4 shrink-0" />
                  <span>Join Discord</span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-70 shrink-0" aria-hidden="true" />
                </a>
              </div>
            </div>
          </section>

          {/* 8. CRAWLABLE PUBLIC FOOTER */}
          <PublicSiteFooter
            onNavigate={(href) => {
              if (href === '/signup') {
                openAuthView('signup');
                return;
              }
              if (href === '/login') {
                openAuthView('login');
                return;
              }
              if (href === '/') {
                closeAuthView();
                return;
              }
              navigatePublicPath(href);
            }}
          />
        </div>
      </div>
    </motion.div>
  );
}
