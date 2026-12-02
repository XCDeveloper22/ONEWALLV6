import type { WorkspaceSection } from '../types/presence';

const SECTION_SEO_LABELS: Record<WorkspaceSection, { title: string; description: string }> = {
  chat: {
    title: 'ONEWALL – World Chat & Shared Post Cards',
    description:
      'Join real-time World Chat on ONEWALL with rich link previews, shared post cards, and emoji reactions.',
  },
  messages: {
    title: 'ONEWALL – Direct Messages, Calls & Link Previews',
    description:
      'Send private Messenger-style 1-on-1 direct messages with voice/video calls, shared post previews, rich link cards, and read receipts on ONEWALL.',
  },
  online: {
    title: 'ONEWALL – Active Community Members Online',
    description:
      'See who is active right now on ONEWALL, explore @username profiles, add mutual friends, and start private chats or calls in real time.',
  },
  feed: {
    title: 'ONEWALL – Trending Feed, Stories, Drafts & Mentions',
    description:
      'Explore trending and latest posts, 24h stories, drafts, @mentions, hashtags, rich link previews, and reactions on the ONEWALL community feed.',
  },
  groups: {
    title: 'ONEWALL – Study Circles & Community Groups',
    description:
      'Join topic or class-based ONEWALL study circles with dedicated feeds, member lists, shared AI Reviewers, and real-time group chat.',
  },
  events: {
    title: 'ONEWALL – Events & Campus Calendar',
    description:
      'Discover and host ONEWALL campus or community events with Going and Interested RSVPs, attendee counts, and automatic reminders.',
  },
  tutoring: {
    title: 'ONEWALL – Peer Tutoring & Notes Exchange',
    description:
      'Connect with peer tutors, share verified lecture notes, request study help, and leave helpful ratings on ONEWALL.',
  },
  confessions: {
    title: 'ONEWALL – Anonymous Confessions Wall',
    description:
      'Read and share anonymous thoughts, stories, reactions, and numbered confessions from Confession #1 onward on the ONEWALL community wall.',
  },
  polls: {
    title: 'ONEWALL – Live Community Polls & Votes',
    description:
      'Create single or multiple-choice polls, set voting deadlines, share surveys, and view live vote results across the ONEWALL community.',
  },
  saved: {
    title: 'ONEWALL – Saved Posts & Private Collections',
    description:
      'Organize bookmarked feed posts, confessions, polls, marketplace listings, and community ideas into private saved collections on ONEWALL.',
  },
  marketplace: {
    title: 'ONEWALL – Community Marketplace & Listings',
    description:
      'Buy, sell, and trade items safely within the ONEWALL community marketplace with photo listings and real-time availability updates.',
  },
  suggestions: {
    title: 'ONEWALL – Suggestion Box & Community Ideas',
    description:
      'Submit feature ideas, upvote community proposals, and track feedback in real time inside the ONEWALL Suggestion Box.',
  },
  'lost-found': {
    title: 'ONEWALL – Lost & Found Community Board',
    description:
      'Report missing belongings or help return found items quickly with photos and location updates on the ONEWALL Lost & Found board.',
  },
  live: {
    title: 'ONEWALL – Live Streams, Mobile, Desktop & OBS Studio',
    description:
      'Watch or broadcast live on ONEWALL from your phone camera, desktop screen up to 250 FPS, or OBS Studio via WHIP.',
  },
  reviewer: {
    title: 'ONEWALL – AI Reviewer, Quizzes, Flashcards & Exam Prep',
    description:
      'Upload PDFs, Word docs, PowerPoint slides, notes, or study photos to build structured reviewers, interactive quizzes, flashcards, and practice exams.',
  },
  ai: {
    title: 'ONEWALL – AI Academic Suite: Lecture Notes, Presentations, Planner & Reviewer',
    description:
      'Generate comprehensive AI lecture notes, presentation slide decks, day-by-day exam study plans, and interactive review quizzes on ONEWALL.',
  },
  games: {
    title: 'ONEWALL – Mini Games: Multiplayer Tetris & Stickman Running',
    description:
      'Play solo or real-time multiplayer Tetris battles and Stickman Running inside the ONEWALL Mini Games arcade.',
  },
  profile: {
    title: 'ONEWALL – Member Profiles, Covers & Friends',
    description:
      'Customize your ONEWALL profile photo or animated GIF, cover banner, bio, and @username while connecting with mutual friends and followers.',
  },
};

const CANONICAL_PRODUCTION_ORIGIN = 'https://www.onewall.online';

function getSeoOrigin(): string {
  if (typeof window === 'undefined') return CANONICAL_PRODUCTION_ORIGIN;
  const host = window.location.hostname.toLowerCase();
  if (host === 'onewall.online' || host === 'www.onewall.online') {
    return CANONICAL_PRODUCTION_ORIGIN;
  }
  return window.location.origin;
}

const LOGIN_SEO_META = {
  title: 'ONEWALL – Sign In (/login)',
  description:
    'Sign in to ONEWALL to access the student community feed, 24h stories, World Chat, Messenger DMs, Live streams, AI Reviewer, confessions, polls, and marketplace.',
};

const STATUS_SEO_META = {
  title: 'ONEWALL – System Status & Uptime (/status)',
  description:
    'Check real-time operational status, service availability, uptime logs, and latency metrics for ONEWALL and ONEWALL AI.',
};

function upsertMetaTag(attr: 'name' | 'property', key: string, content: string): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonicalLink(href: string): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

export function syncNotFoundMetadata(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const title = 'ONEWALL – Page Not Found (404)';
  const description =
    'The requested ONEWALL page could not be found. Return to the community feed, messages, or active online members.';
  const currentUrl = getSeoOrigin() + window.location.pathname;

  document.title = title;
  upsertCanonicalLink(currentUrl);
  upsertMetaTag('name', 'description', description);
  upsertMetaTag('property', 'og:url', currentUrl);
  upsertMetaTag('property', 'og:title', title);
  upsertMetaTag('property', 'og:description', description);
  upsertMetaTag('name', 'twitter:url', currentUrl);
  upsertMetaTag('name', 'twitter:title', title);
  upsertMetaTag('name', 'twitter:description', description);
}

export function syncSectionMetadata(
  section: WorkspaceSection | 'login' | 'status' | null,
  detail?: { profileName?: string; profileUsername?: string },
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  const currentUrl =
    getSeoOrigin() + window.location.pathname + (section === 'profile' ? window.location.search : '');
  let meta =
    section === 'login'
      ? LOGIN_SEO_META
      : section === 'status'
        ? STATUS_SEO_META
        : section
          ? SECTION_SEO_LABELS[section]
          : {
              title: 'ONEWALL – Community Feed, Chat & AI Reviewer',
              description:
                'Connect on ONEWALL with a trending community feed, 24h stories, drafts, @mentions, rich link previews, Messenger DMs, Live streams, AI Reviewer, confessions, polls, and marketplace.',
            };

  if (section === 'profile' && (detail?.profileName || detail?.profileUsername)) {
    const handle = detail.profileUsername ? `@${detail.profileUsername}` : '';
    const display = detail.profileName || handle || 'Member';
    meta = {
      title: `${display}${handle && detail.profileName ? ` (${handle})` : ''} – ONEWALL Profile`,
      description: `View ${display}'s posts, mutual friends, bio, and activity on ONEWALL.`,
    };
  }

  document.title = meta.title;
  upsertCanonicalLink(currentUrl);
  upsertMetaTag('name', 'description', meta.description);
  upsertMetaTag('property', 'og:url', currentUrl);
  upsertMetaTag('property', 'og:title', meta.title);
  upsertMetaTag('property', 'og:description', meta.description);
  upsertMetaTag('name', 'twitter:url', currentUrl);
  upsertMetaTag('name', 'twitter:title', meta.title);
  upsertMetaTag('name', 'twitter:description', meta.description);
}
