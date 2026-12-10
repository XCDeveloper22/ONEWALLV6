import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  HelpCircle,
  Info,
  Lock,
  Mail,
  Moon,
  Shield,
  Sun,
} from 'lucide-react';
import type { MouseEvent } from 'react';
import { useViewport } from '../hooks/useViewport';
import { DISCORD_SERVER_URL, FACEBOOK_PAGE_URL } from '../lib/identity';
import {
  PUBLIC_FOOTER_LINKS,
  PUBLIC_PRIMARY_NAV_LINKS,
  PUBLIC_SEO_ROUTES,
  type PublicInfoRouteKey,
} from '../lib/seoConfig';
import { useThemeMode } from '../services/moderationService';
import { DiscordIcon } from './DiscordIcon';
import { OnewallLogo } from './OnewallLogo';

interface PublicPageViewProps {
  routeKey: PublicInfoRouteKey;
  isAuthenticated: boolean;
  onNavigate: (path: string) => void;
}

const ONEWALL_VALUES: ReadonlyArray<{ title: string; description: string }> = [
  {
    title: 'Expression',
    description:
      'Every college student should have an accessible place to share thoughts, questions, and campus stories.',
  },
  {
    title: 'Community',
    description:
      'OneWall becomes meaningful through shared experiences, campus groups, and constructive student conversations.',
  },
  {
    title: 'Respect',
    description:
      'Open expression comes with responsibility toward fellow students across every feed, thread, and chat room.',
  },
  {
    title: 'Privacy',
    description:
      'Members deserve clear controls, transparent data practices, and safe options to post publicly or anonymously.',
  },
];

const HELP_TOPICS: ReadonlyArray<{
  title: string;
  summary: string;
  steps: ReadonlyArray<string>;
}> = [
  {
    title: 'Creating an account & signing in',
    summary:
      'OneWall uses secure Google sign-in so students do not have to remember an extra password.',
    steps: [
      'Open the Sign up or Log in page and select Continue with Google.',
      'Choose your Google account to create or access your OneWall profile.',
      'Customize your display name, @username, bio, and avatar anytime from your profile.',
    ],
  },
  {
    title: 'Posting on the Community Feed & Confessions',
    summary:
      'Share thoughts, media, polls, or campus updates publicly or switch to Anonymous Mode.',
    steps: [
      'Use the Campus Composer at the top of the Feed to publish text, images, @mentions, or polls.',
      'Switch to Anonymous Confessions or configure a codename when you want privacy.',
      'Save posts into private collections or share post cards directly into World Chat or DMs.',
    ],
  },
  {
    title: 'Real-time Chat, Direct Messages & Live Streams',
    summary:
      'Connect one-on-one in Messenger-style DMs or talk with your campus in World Chat.',
    steps: [
      'Open Messages for private 1-on-1 threads, reactions, read receipts, and voice or video calls.',
      'Open World Chat for shared campus-wide conversations and active student presence.',
      'Use Live Streams to broadcast or watch study sessions, Q&As, and campus streams.',
    ],
  },
  {
    title: 'Reporting, Muting & Blocking Controls',
    summary:
      'Built-in moderation tools help keep OneWall respectful and safe for all students.',
    steps: [
      'Use the menu on any post, comment, or chat message to report violations to moderators.',
      'Mute or block specific accounts anytime to immediately hide their messages and posts.',
      'Review our Community Guidelines or contact our support team for urgent safety issues.',
    ],
  },
];

export function PublicPageView({
  routeKey,
  isAuthenticated,
  onNavigate,
}: PublicPageViewProps) {
  const viewport = useViewport();
  const [theme, , toggleTheme] = useThemeMode();
  const meta = PUBLIC_SEO_ROUTES[routeKey];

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
    onNavigate(href);
  };

  const renderBadgeIcon = () => {
    if (routeKey === 'about') return <Info className="w-6 h-6" aria-hidden="true" />;
    if (routeKey === 'help') return <HelpCircle className="w-6 h-6" aria-hidden="true" />;
    if (routeKey === 'contact') return <Mail className="w-6 h-6" aria-hidden="true" />;
    if (routeKey === 'privacy') return <Lock className="w-6 h-6" aria-hidden="true" />;
    return <Shield className="w-6 h-6" aria-hidden="true" />;
  };

  return (
    <div
      style={{ height: `${viewport.visualHeight}px` }}
      className="w-full overflow-x-hidden overflow-y-auto overscroll-y-contain bg-[#F8FAFC] dark:bg-[#07090F] text-[#1C1014] dark:text-[#F1F5F9] flex flex-col pb-safe"
    >
      {/* Consistent Top Navigation Bar with Real Crawlable HTML Links */}
      <header className="sticky top-0 z-30 shrink-0 pt-safe bg-[#F8FAFC]/92 dark:bg-[#07090F]/92 backdrop-blur-md border-b border-black/[0.08] dark:border-white/[0.08]">
        <div className="max-w-[1120px] mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
          <a
            href="/"
            onClick={(e) => handleLinkClick(e, '/')}
            aria-label="OneWall Home"
            className="shrink-0"
          >
            <OnewallLogo size="sm" showWordmark={true} />
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-5 text-xs lg:text-[13px] font-medium text-[#5C434B] dark:text-zinc-300"
          >
            {PUBLIC_PRIMARY_NAV_LINKS.map((link) => {
              const isCurrent = link.href === meta.path;
              return (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={(e) => handleLinkClick(e, link.href)}
                  aria-current={isCurrent ? 'page' : undefined}
                  className={`whitespace-nowrap transition-colors hover:text-[#1C1014] dark:hover:text-white ${
                    isCurrent
                      ? 'font-bold text-[#881337] dark:text-rose-300'
                      : ''
                  }`}
                >
                  {link.label}
                </a>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="w-9 h-9 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] text-[#1C1014] dark:text-zinc-200 inline-flex items-center justify-center cursor-pointer hover:bg-black/[0.08] dark:hover:bg-white/[0.1]"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            {isAuthenticated ? (
              <a
                href="/u/4/apps/feed"
                onClick={(e) => handleLinkClick(e, '/u/4/apps/feed')}
                className="min-h-[36px] px-3.5 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <span>Open Feed</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            ) : (
              <>
                <a
                  href="/login"
                  onClick={(e) => handleLinkClick(e, '/login')}
                  className="hidden sm:inline-flex min-h-[36px] px-3 rounded-xl border border-black/[0.12] dark:border-white/[0.14] text-xs font-semibold text-[#1C1014] dark:text-zinc-100 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] items-center whitespace-nowrap"
                >
                  Log in
                </a>
                <a
                  href="/signup"
                  onClick={(e) => handleLinkClick(e, '/signup')}
                  className="min-h-[36px] px-3.5 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-bold inline-flex items-center whitespace-nowrap"
                >
                  Sign up
                </a>
              </>
            )}
          </div>
        </div>

        {/* Mobile Secondary Quick Nav Strip */}
        <nav
          aria-label="Public pages"
          className="md:hidden border-t border-black/[0.06] dark:border-white/[0.07] px-4 py-2 flex items-center gap-4 overflow-x-auto no-scrollbar text-xs font-medium text-[#5C434B] dark:text-zinc-300"
        >
          <a
            href="/"
            onClick={(e) => handleLinkClick(e, '/')}
            className="whitespace-nowrap hover:text-[#1C1014] dark:hover:text-white"
          >
            Home
          </a>
          {PUBLIC_PRIMARY_NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={(e) => handleLinkClick(e, link.href)}
              aria-current={link.href === meta.path ? 'page' : undefined}
              className={`whitespace-nowrap ${
                link.href === meta.path
                  ? 'font-bold text-[#881337] dark:text-rose-300'
                  : 'hover:text-[#1C1014] dark:hover:text-white'
              }`}
            >
              {link.label}
            </a>
          ))}
        </nav>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[920px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8">
        {/* Breadcrumb Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Breadcrumb" className="text-xs text-[#5C434B] dark:text-zinc-400">
            <ol className="flex items-center gap-2">
              <li>
                <a
                  href="/"
                  onClick={(e) => handleLinkClick(e, '/')}
                  className="hover:text-[#1C1014] dark:hover:text-white hover:underline underline-offset-4"
                >
                  Home
                </a>
              </li>
              <li aria-hidden="true">/</li>
              <li aria-current="page" className="font-semibold text-[#1C1014] dark:text-zinc-200">
                {meta.breadcrumbName}
              </li>
            </ol>
          </nav>

          <a
            href="/"
            onClick={(e) => handleLinkClick(e, '/')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#881337] dark:text-rose-300 hover:underline underline-offset-4"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to OneWall Home</span>
          </a>
        </div>

        {/* Hero / Page Header */}
        <section className="rounded-2xl bg-white dark:bg-[#0D1017] border border-black/[0.08] dark:border-white/[0.1] p-6 sm:p-8 space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#881337]/10 dark:bg-rose-500/15 text-[#881337] dark:text-rose-300 flex items-center justify-center">
            {renderBadgeIcon()}
          </div>
          <h1 className="font-serif text-3xl sm:text-4xl font-bold tracking-tight text-[#1C1014] dark:text-white">
            {meta.h1}
          </h1>
          <p className="text-sm sm:text-base text-[#5C434B] dark:text-zinc-300 leading-relaxed max-w-[65ch]">
            {meta.lead}
          </p>
        </section>

        {/* Page-Specific Rich SEO & User Content */}
        {routeKey === 'about' && (
          <article className="space-y-8">
            <section className="rounded-2xl bg-white dark:bg-[#0D1017] border border-black/[0.08] dark:border-white/[0.1] p-6 sm:p-8 space-y-4">
              <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#1C1014] dark:text-white">
                Our Mission &amp; Purpose
              </h2>
              <p className="text-sm sm:text-[15px] text-[#2D141B] dark:text-zinc-300 leading-relaxed">
                OneWall is a social platform and digital community for college students. It gives students a dedicated place to share campus posts, connect with peers, join study communities, chat in real time, and discover campus stories.
              </p>
              <p className="text-sm sm:text-[15px] text-[#2D141B] dark:text-zinc-300 leading-relaxed">
                Whether you want to post publicly with your student profile, ask a question anonymously on the confessions wall, collaborate in study circles, or turn lecture notes into review quizzes, OneWall brings everything together in one fast, mobile-friendly space.
              </p>
              <div className="pt-2 flex flex-wrap gap-3 text-xs font-semibold">
                <a
                  href="/help"
                  onClick={(e) => handleLinkClick(e, '/help')}
                  className="text-[#881337] dark:text-rose-300 hover:underline underline-offset-4"
                >
                  Explore the OneWall Help Center
                </a>
                <span aria-hidden="true">·</span>
                <a
                  href="/guidelines"
                  onClick={(e) => handleLinkClick(e, '/guidelines')}
                  className="text-[#881337] dark:text-rose-300 hover:underline underline-offset-4"
                >
                  Read Community Guidelines
                </a>
                <span aria-hidden="true">·</span>
                <a
                  href="/contact"
                  onClick={(e) => handleLinkClick(e, '/contact')}
                  className="text-[#881337] dark:text-rose-300 hover:underline underline-offset-4"
                >
                  Contact OneWall
                </a>
              </div>
            </section>

            <section className="space-y-4">
              <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#1C1014] dark:text-white">
                Core Values
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {ONEWALL_VALUES.map((val) => (
                  <div
                    key={val.title}
                    className="rounded-2xl bg-white dark:bg-[#0D1017] border border-black/[0.08] dark:border-white/[0.1] p-5 space-y-1.5"
                  >
                    <h3 className="text-base font-bold text-[#1C1014] dark:text-white">
                      {val.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-[#5C434B] dark:text-zinc-400 leading-relaxed">
                      {val.description}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-2xl bg-white dark:bg-[#0D1017] border border-black/[0.08] dark:border-white/[0.1] p-6 sm:p-8 space-y-3">
              <h2 className="font-serif text-xl font-bold text-[#1C1014] dark:text-white">
                Built by XCDevs for College Communities
              </h2>
              <p className="text-sm sm:text-[15px] text-[#2D141B] dark:text-zinc-300 leading-relaxed">
                OneWall was conceptualized and developed by XCDevs as an independent platform focused on simple, expressive, and safe online student interaction.
              </p>
              <div className="pt-2 flex flex-wrap items-center gap-3">
                <a
                  href="/signup"
                  onClick={(e) => handleLinkClick(e, '/signup')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs sm:text-sm font-bold"
                >
                  <span>Create your OneWall account</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </a>
                <a
                  href="/login"
                  onClick={(e) => handleLinkClick(e, '/login')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-black/[0.12] dark:border-white/[0.14] text-xs sm:text-sm font-semibold hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
                >
                  <span>Log in to OneWall</span>
                </a>
              </div>
            </section>
          </article>
        )}

        {routeKey === 'help' && (
          <article className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {HELP_TOPICS.map((topic) => (
                <section
                  key={topic.title}
                  className="rounded-2xl bg-white dark:bg-[#0D1017] border border-black/[0.08] dark:border-white/[0.1] p-5 sm:p-6 space-y-3"
                >
                  <h2 className="font-serif text-lg sm:text-xl font-bold text-[#1C1014] dark:text-white">
                    {topic.title}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#5C434B] dark:text-zinc-400 leading-relaxed">
                    {topic.summary}
                  </p>
                  <ul className="space-y-2 pt-1">
                    {topic.steps.map((step) => (
                      <li
                        key={step}
                        className="flex items-start gap-2 text-xs sm:text-[13px] text-[#2D141B] dark:text-zinc-300 leading-relaxed"
                      >
                        <CheckCircle2
                          className="w-4 h-4 text-[#881337] dark:text-rose-400 shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>{step}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>

            <section className="rounded-2xl bg-white dark:bg-[#0D1017] border border-black/[0.08] dark:border-white/[0.1] p-6 space-y-3">
              <h2 className="font-serif text-xl font-bold text-[#1C1014] dark:text-white">
                Need additional help?
              </h2>
              <p className="text-sm text-[#5C434B] dark:text-zinc-300 leading-relaxed">
                Check real-time service health on{' '}
                <a
                  href="/status"
                  onClick={(e) => handleLinkClick(e, '/status')}
                  className="font-semibold text-[#881337] dark:text-rose-300 hover:underline underline-offset-4"
                >
                  OneWall System Status
                </a>
                , review our{' '}
                <a
                  href="/guidelines"
                  onClick={(e) => handleLinkClick(e, '/guidelines')}
                  className="font-semibold text-[#881337] dark:text-rose-300 hover:underline underline-offset-4"
                >
                  Community Guidelines
                </a>
                , or reach out directly via{' '}
                <a
                  href="/contact"
                  onClick={(e) => handleLinkClick(e, '/contact')}
                  className="font-semibold text-[#881337] dark:text-rose-300 hover:underline underline-offset-4"
                >
                  Contact OneWall
                </a>
                .
              </p>
            </section>
          </article>
        )}

        {routeKey === 'guidelines' && (
          <article className="rounded-2xl bg-white dark:bg-[#0D1017] border border-black/[0.08] dark:border-white/[0.1] p-6 sm:p-8 space-y-6 text-sm sm:text-[15px] text-[#2D141B] dark:text-zinc-300 leading-relaxed">
            <section className="space-y-2">
              <h2 className="font-serif text-xl font-bold text-[#1C1014] dark:text-white">
                1. Treat Fellow Students with Respect
              </h2>
              <p>
                Harassment, bullying, hate speech, doxxing, or targeted personal attacks are strictly prohibited across the public feed, anonymous confessions, comments, direct messages, and World Chat.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="font-serif text-xl font-bold text-[#1C1014] dark:text-white">
                2. Use Anonymous Posting Responsibly
              </h2>
              <p>
                Anonymous confessions and codename chats exist to encourage honest campus support and open discussion—not to harm, impersonate, or threaten others. Moderation and automated safety filters protect every space.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="font-serif text-xl font-bold text-[#1C1014] dark:text-white">
                3. No Spam, Scams, or Illegal Content
              </h2>
              <p>
                Keep marketplace listings honest, do not flood chats with repetitive promotions, and never upload malicious links or unlawful content.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="font-serif text-xl font-bold text-[#1C1014] dark:text-white">
                4. Reporting &amp; Enforcement
              </h2>
              <p>
                Members can report content, mute users, or block accounts anytime. Review our{' '}
                <a
                  href="/terms"
                  onClick={(e) => handleLinkClick(e, '/terms')}
                  className="font-semibold text-[#881337] dark:text-rose-300 hover:underline underline-offset-4"
                >
                  Terms of Service
                </a>{' '}
                and{' '}
                <a
                  href="/privacy"
                  onClick={(e) => handleLinkClick(e, '/privacy')}
                  className="font-semibold text-[#881337] dark:text-rose-300 hover:underline underline-offset-4"
                >
                  Privacy Policy
                </a>{' '}
                or{' '}
                <a
                  href="/contact"
                  onClick={(e) => handleLinkClick(e, '/contact')}
                  className="font-semibold text-[#881337] dark:text-rose-300 hover:underline underline-offset-4"
                >
                  contact our moderation team
                </a>
                .
              </p>
            </section>
          </article>
        )}

        {routeKey === 'terms' && (
          <article className="rounded-2xl bg-white dark:bg-[#0D1017] border border-black/[0.08] dark:border-white/[0.1] p-6 sm:p-8 space-y-6 text-sm sm:text-[15px] text-[#2D141B] dark:text-zinc-300 leading-relaxed">
            <p className="text-xs font-mono text-[#6B5058] dark:text-zinc-400">
              Last updated: December 2026
            </p>
            <section className="space-y-2">
              <h2 className="font-serif text-xl font-bold text-[#1C1014] dark:text-white">
                1. Acceptance of Terms
              </h2>
              <p>
                By accessing or using OneWall (https://onewall.online/), you agree to these Terms of Service and our{' '}
                <a
                  href="/guidelines"
                  onClick={(e) => handleLinkClick(e, '/guidelines')}
                  className="font-semibold text-[#881337] dark:text-rose-300 hover:underline underline-offset-4"
                >
                  Community Guidelines
                </a>
                .
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="font-serif text-xl font-bold text-[#1C1014] dark:text-white">
                2. Accounts &amp; Authentication
              </h2>
              <p>
                You sign in to OneWall via Google authentication. You are responsible for activity under your account and for maintaining accurate, respectful profile details.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="font-serif text-xl font-bold text-[#1C1014] dark:text-white">
                3. User Content &amp; Rights
              </h2>
              <p>
                You retain ownership of posts, study notes, and media you share on OneWall. By posting content, you grant OneWall permission to host and display that content according to your chosen public or community visibility settings.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="font-serif text-xl font-bold text-[#1C1014] dark:text-white">
                4. Moderation &amp; Questions
              </h2>
              <p>
                OneWall may restrict or remove content or accounts that violate platform safety rules. For questions regarding these terms, please visit{' '}
                <a
                  href="/contact"
                  onClick={(e) => handleLinkClick(e, '/contact')}
                  className="font-semibold text-[#881337] dark:text-rose-300 hover:underline underline-offset-4"
                >
                  Contact OneWall
                </a>
                .
              </p>
            </section>
          </article>
        )}

        {routeKey === 'privacy' && (
          <article className="rounded-2xl bg-white dark:bg-[#0D1017] border border-black/[0.08] dark:border-white/[0.1] p-6 sm:p-8 space-y-6 text-sm sm:text-[15px] text-[#2D141B] dark:text-zinc-300 leading-relaxed">
            <p className="text-xs font-mono text-[#6B5058] dark:text-zinc-400">
              Last updated: December 2026
            </p>
            <section className="space-y-2">
              <h2 className="font-serif text-xl font-bold text-[#1C1014] dark:text-white">
                1. Information We Collect
              </h2>
              <p>
                When you sign in with Google, OneWall receives basic authentication details (email address and display name via Supabase Auth) along with profile customizations, posts, messages, and study resources you choose to create.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="font-serif text-xl font-bold text-[#1C1014] dark:text-white">
                2. How Your Data Is Used
              </h2>
              <p>
                Your data is used strictly to deliver OneWall community features—authenticating your account, displaying your feed and profile, delivering direct messages and World Chat, and syncing study workspace content.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="font-serif text-xl font-bold text-[#1C1014] dark:text-white">
                3. Security &amp; Access Controls
              </h2>
              <p>
                Private messages, user dashboards, and account profiles are protected behind authentication and Supabase Row Level Security (RLS) policies over encrypted HTTPS transit, and are excluded from public search indexing.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="font-serif text-xl font-bold text-[#1C1014] dark:text-white">
                4. Privacy Questions
              </h2>
              <p>
                If you have questions about your privacy or want assistance managing your account, reach out via{' '}
                <a
                  href="/contact"
                  onClick={(e) => handleLinkClick(e, '/contact')}
                  className="font-semibold text-[#881337] dark:text-rose-300 hover:underline underline-offset-4"
                >
                  Contact OneWall
                </a>{' '}
                or visit our{' '}
                <a
                  href="/help"
                  onClick={(e) => handleLinkClick(e, '/help')}
                  className="font-semibold text-[#881337] dark:text-rose-300 hover:underline underline-offset-4"
                >
                  Help Center
                </a>
                .
              </p>
            </section>
          </article>
        )}

        {routeKey === 'contact' && (
          <article className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <section className="rounded-2xl bg-white dark:bg-[#0D1017] border border-black/[0.08] dark:border-white/[0.1] p-5 space-y-3">
                <h2 className="font-serif text-lg font-bold text-[#1C1014] dark:text-white">
                  Email Support
                </h2>
                <p className="text-xs sm:text-sm text-[#5C434B] dark:text-zinc-400 leading-relaxed">
                  For account questions, privacy inquiries, or campus feedback, email our team directly.
                </p>
                <a
                  href="mailto:support@onewall.online"
                  className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-[#881337] dark:text-rose-300 hover:underline underline-offset-4"
                >
                  <Mail className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>support@onewall.online</span>
                </a>
              </section>

              <section className="rounded-2xl bg-white dark:bg-[#0D1017] border border-black/[0.08] dark:border-white/[0.1] p-5 space-y-3">
                <h2 className="font-serif text-lg font-bold text-[#1C1014] dark:text-white">
                  Discord Community
                </h2>
                <p className="text-xs sm:text-sm text-[#5C434B] dark:text-zinc-400 leading-relaxed">
                  Join our official student Discord server for live updates, bug reports, and feature suggestions.
                </p>
                <a
                  href={DISCORD_SERVER_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-[#881337] dark:text-rose-300 hover:underline underline-offset-4"
                >
                  <DiscordIcon className="w-4 h-4 shrink-0" />
                  <span>Join OneWall Discord</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </section>

              <section className="rounded-2xl bg-white dark:bg-[#0D1017] border border-black/[0.08] dark:border-white/[0.1] p-5 space-y-3">
                <h2 className="font-serif text-lg font-bold text-[#1C1014] dark:text-white">
                  Official Facebook Page
                </h2>
                <p className="text-xs sm:text-sm text-[#5C434B] dark:text-zinc-400 leading-relaxed">
                  Follow announcements and campus community highlights on the official OneWall Facebook page.
                </p>
                <a
                  href={FACEBOOK_PAGE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-[#881337] dark:text-rose-300 hover:underline underline-offset-4"
                >
                  <span>Visit OneWall on Facebook</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </section>
            </div>

            <section className="rounded-2xl bg-white dark:bg-[#0D1017] border border-black/[0.08] dark:border-white/[0.1] p-6 space-y-3">
              <h2 className="font-serif text-xl font-bold text-[#1C1014] dark:text-white">
                Helpful Links
              </h2>
              <p className="text-sm text-[#5C434B] dark:text-zinc-300 leading-relaxed">
                Looking for answers right away? Visit the{' '}
                <a
                  href="/help"
                  onClick={(e) => handleLinkClick(e, '/help')}
                  className="font-semibold text-[#881337] dark:text-rose-300 hover:underline underline-offset-4"
                >
                  OneWall Help Center
                </a>
                , verify uptime on{' '}
                <a
                  href="/status"
                  onClick={(e) => handleLinkClick(e, '/status')}
                  className="font-semibold text-[#881337] dark:text-rose-300 hover:underline underline-offset-4"
                >
                  System Status
                </a>
                , or read our{' '}
                <a
                  href="/about"
                  onClick={(e) => handleLinkClick(e, '/about')}
                  className="font-semibold text-[#881337] dark:text-rose-300 hover:underline underline-offset-4"
                >
                  About OneWall
                </a>{' '}
                page.
              </p>
            </section>
          </article>
        )}
      </main>

      {/* Consistent Crawlable Footer */}
      <footer className="border-t border-black/[0.08] dark:border-white/[0.08] mt-8">
        <div className="max-w-[1120px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-4 text-xs text-[#5C434B] dark:text-zinc-400">
          <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {PUBLIC_FOOTER_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => handleLinkClick(e, link.href)}
                className="hover:text-[#1C1014] dark:hover:text-white hover:underline underline-offset-4"
              >
                {link.label}
              </a>
            ))}
          </nav>
          <p className="text-[11px] text-[#7A626A] dark:text-zinc-500">
            &copy; {new Date().getFullYear()} OneWall · A social platform and digital community for college students.
          </p>
        </div>
      </footer>
    </div>
  );
}
