import type { WorkspaceSection } from '../types/presence';
import {
  buildPublicJsonLdGraph,
  CANONICAL_ORIGIN,
  PUBLIC_SEO_ROUTES,
  type PublicSeoRouteKey,
} from './seoConfig';

const SECTION_SEO_LABELS: Record<WorkspaceSection, { title: string; description: string }> = {
  chat: {
    title: 'OneWall – World Chat & Shared Post Cards',
    description:
      'Join real-time World Chat on OneWall with rich link previews, shared post cards, and emoji reactions.',
  },
  messages: {
    title: 'OneWall – Direct Messages, Calls & Link Previews',
    description:
      'Send private Messenger-style 1-on-1 direct messages with voice/video calls, shared post previews, and read receipts on OneWall.',
  },
  online: {
    title: 'OneWall – Active Community Members Online',
    description:
      'See who is active right now on OneWall, explore @username profiles, and start private chats in real time.',
  },
  feed: {
    title: 'OneWall – Trending Feed, Stories, Drafts & Mentions',
    description:
      'Explore trending and latest posts, 24h stories, drafts, @mentions, rich link previews, and reactions on the OneWall community feed.',
  },
  groups: {
    title: 'OneWall – Study Circles & Community Groups',
    description:
      'Join topic or class-based OneWall study circles with dedicated feeds, member lists, and real-time group chat.',
  },
  events: {
    title: 'OneWall – Events & Campus Calendar',
    description:
      'Discover and host OneWall campus or community events with Going and Interested RSVPs and reminders.',
  },
  tutoring: {
    title: 'OneWall – Peer Tutoring & Notes Exchange',
    description:
      'Connect with peer tutors, share verified lecture notes, request study help, and leave ratings on OneWall.',
  },
  confessions: {
    title: 'OneWall – Anonymous Confessions Wall',
    description:
      'Read and share anonymous thoughts, stories, reactions, and numbered confessions on the OneWall community wall.',
  },
  polls: {
    title: 'OneWall – Live Community Polls & Votes',
    description:
      'Create single or multiple-choice polls, set voting deadlines, and view live vote results across the OneWall community.',
  },
  saved: {
    title: 'OneWall – Saved Posts & Private Collections',
    description:
      'Organize bookmarked feed posts, confessions, polls, and marketplace listings into private saved collections on OneWall.',
  },
  marketplace: {
    title: 'OneWall – Community Marketplace & Listings',
    description:
      'Buy, sell, and trade items safely within the OneWall community marketplace with photo listings.',
  },
  suggestions: {
    title: 'OneWall – Suggestion Box & Community Ideas',
    description:
      'Submit feature ideas, upvote community proposals, and track feedback in real time inside OneWall.',
  },
  'lost-found': {
    title: 'OneWall – Lost & Found Community Board',
    description:
      'Report missing belongings or help return found items quickly on the OneWall Lost & Found board.',
  },
  live: {
    title: 'OneWall – Live Streams, Mobile, Desktop & OBS Studio',
    description:
      'Watch or broadcast live on OneWall from your phone camera, desktop screen, or OBS Studio.',
  },
  reviewer: {
    title: 'OneWall – AI Reviewer, Quizzes, Flashcards & Exam Prep',
    description:
      'Upload PDFs, Word docs, slides, notes, or study photos to build structured reviewers, quizzes, and flashcards on OneWall.',
  },
  ai: {
    title: 'OneWall – AI Academic Suite: Notes, Planner & Reviewer',
    description:
      'Generate AI lecture notes, study plans, and interactive review quizzes on OneWall.',
  },
  games: {
    title: 'OneWall – Mini Games Arcade',
    description:
      'Play solo or multiplayer mini games inside the OneWall community arcade.',
  },
  websites: {
    title: 'OneWall – My Websites Hosting & Deployment',
    description:
      'Upload, build, and deploy static websites, React, Vite, and Vue apps to your OneWall subdomain or custom domain.',
  },
  profile: {
    title: 'OneWall – Member Profiles, Covers & Friends',
    description:
      'Customize your OneWall profile photo, cover banner, bio, and @username while connecting with campus peers.',
  },
};

function getSeoOrigin(): string {
  if (typeof window === 'undefined') return CANONICAL_ORIGIN;
  const host = window.location.hostname.toLowerCase();
  if (host === 'onewall.online' || host === 'www.onewall.online') {
    return CANONICAL_ORIGIN;
  }
  return window.location.origin;
}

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

function upsertJsonLd(data: Record<string, unknown>): void {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector<HTMLScriptElement>('script[type="application/ld+json"]');
  if (!el) {
    el = document.createElement('script');
    el.setAttribute('type', 'application/ld+json');
    document.head.appendChild(el);
  }
  el.textContent = JSON.stringify(data);
}

export function syncPublicSeoMetadata(routeKey: PublicSeoRouteKey): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const meta = PUBLIC_SEO_ROUTES[routeKey];
  const host = window.location.hostname.toLowerCase();
  const origin =
    host === 'onewall.online' || host === 'www.onewall.online'
      ? CANONICAL_ORIGIN
      : CANONICAL_ORIGIN;
  const canonicalUrl = `${origin}${meta.path === '/' ? '/' : meta.path}`;

  document.title = meta.title;
  upsertCanonicalLink(canonicalUrl);
  upsertMetaTag('name', 'description', meta.description);
  upsertMetaTag('name', 'robots', meta.robots);
  upsertMetaTag('property', 'og:site_name', 'OneWall');
  upsertMetaTag('property', 'og:url', canonicalUrl);
  upsertMetaTag('property', 'og:title', meta.title);
  upsertMetaTag('property', 'og:description', meta.description);
  upsertMetaTag('name', 'twitter:url', canonicalUrl);
  upsertMetaTag('name', 'twitter:title', meta.title);
  upsertMetaTag('name', 'twitter:description', meta.description);
  upsertJsonLd(buildPublicJsonLdGraph(routeKey));
}

export function syncNotFoundMetadata(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const title = 'OneWall – Page Not Found (404)';
  const description =
    'The requested OneWall page could not be found. Return to the OneWall homepage, Help Center, or About page.';
  const currentUrl = `${CANONICAL_ORIGIN}/`;

  document.title = title;
  upsertCanonicalLink(currentUrl);
  upsertMetaTag('name', 'description', description);
  upsertMetaTag('name', 'robots', 'noindex, nofollow');
  upsertMetaTag('property', 'og:url', currentUrl);
  upsertMetaTag('property', 'og:title', title);
  upsertMetaTag('property', 'og:description', description);
  upsertMetaTag('name', 'twitter:url', currentUrl);
  upsertMetaTag('name', 'twitter:title', title);
  upsertMetaTag('name', 'twitter:description', description);
}

export function syncSectionMetadata(
  section: WorkspaceSection | PublicSeoRouteKey | null,
  detail?: { profileName?: string; profileUsername?: string },
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  if (section && section in PUBLIC_SEO_ROUTES) {
    syncPublicSeoMetadata(section as PublicSeoRouteKey);
    return;
  }

  const currentUrl =
    getSeoOrigin() + window.location.pathname + (section === 'profile' ? window.location.search : '');
  let meta =
    section && section in SECTION_SEO_LABELS
      ? SECTION_SEO_LABELS[section as WorkspaceSection]
      : {
          title: PUBLIC_SEO_ROUTES.home.title,
          description: PUBLIC_SEO_ROUTES.home.description,
        };

  if (section === 'profile' && (detail?.profileName || detail?.profileUsername)) {
    const handle = detail.profileUsername ? `@${detail.profileUsername}` : '';
    const display = detail.profileName || handle || 'Member';
    meta = {
      title: `${display}${handle && detail.profileName ? ` (${handle})` : ''} – OneWall Profile`,
      description: `View ${display}'s profile and activity on OneWall.`,
    };
  }

  document.title = meta.title;
  upsertCanonicalLink(currentUrl);
  upsertMetaTag('name', 'description', meta.description);
  // Authenticated / private workspace screens must remain noindex
  upsertMetaTag('name', 'robots', 'noindex, nofollow');
  upsertMetaTag('property', 'og:url', currentUrl);
  upsertMetaTag('property', 'og:title', meta.title);
  upsertMetaTag('property', 'og:description', meta.description);
  upsertMetaTag('name', 'twitter:url', currentUrl);
  upsertMetaTag('name', 'twitter:title', meta.title);
  upsertMetaTag('name', 'twitter:description', meta.description);
}
