import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {VitePWA} from 'vite-plugin-pwa';
import {defineConfig} from 'vite';

const ROUTE_META: Record<string, {title: string; description: string}> = {
  login: {
    title: 'ONEWALL – Sign In (/login)',
    description:
      'Sign in to ONEWALL to access the student community feed, 24h stories, World Chat, Messenger DMs, Live streams, AI Reviewer, confessions, polls, and marketplace.',
  },
  feed: {
    title: 'ONEWALL – Trending Feed, Stories, Drafts &amp; Mentions',
    description:
      'Explore trending and latest posts, 24h stories, drafts, @mentions, hashtags, rich link previews, and reactions on the ONEWALL community feed.',
  },
  messages: {
    title: 'ONEWALL – Direct Messages, Calls &amp; Link Previews',
    description:
      'Send private Messenger-style 1-on-1 direct messages with voice/video calls, shared post previews, rich link cards, and read receipts on ONEWALL.',
  },
  chat: {
    title: 'ONEWALL – World Chat &amp; Shared Post Cards',
    description:
      'Join real-time World Chat on ONEWALL with rich link previews, shared post cards, and emoji reactions.',
  },
  online: {
    title: 'ONEWALL – Active Community Members Online',
    description:
      'See who is active right now on ONEWALL, explore @username profiles, add mutual friends, and start private chats or calls in real time.',
  },
  ai: {
    title: 'ONEWALL – ONEWALL AI Assistant &amp; General Q&amp;A',
    description:
      'Ask ONEWALL AI anything in general—get instant expert answers, coding help, brainstorming ideas, and creative assistance.',
  },
  groups: {
    title: 'ONEWALL – Study Circles &amp; Community Groups',
    description:
      'Join topic or class-based study circles with dedicated feeds, member lists, shared AI Reviewers, and real-time group chat.',
  },
  events: {
    title: 'ONEWALL – Events &amp; Campus Calendar',
    description:
      'Create and RSVP to campus or community events with Going and Interested counts and automatic reminder notifications.',
  },
  tutoring: {
    title: 'ONEWALL – Peer Tutoring &amp; Notes Exchange',
    description:
      'Connect with peer tutors, request study help, share verified lecture notes, and leave helpful ratings on ONEWALL.',
  },
  marketplace: {
    title: 'ONEWALL – Community Marketplace &amp; Listings',
    description:
      'Buy, sell, and trade items safely within the ONEWALL community marketplace with photo listings and real-time availability updates.',
  },
  suggestions: {
    title: 'ONEWALL – Suggestion Box &amp; Community Ideas',
    description:
      'Submit feature ideas, upvote community proposals, and track feedback in real time inside the ONEWALL Suggestion Box.',
  },
  confessions: {
    title: 'ONEWALL – Anonymous Confessions Wall',
    description:
      'Read and share anonymous thoughts, stories, reactions, and numbered confessions from Confession #1 onward on the ONEWALL community wall.',
  },
  polls: {
    title: 'ONEWALL – Live Community Polls &amp; Votes',
    description:
      'Create single or multiple-choice polls, set voting deadlines, share surveys, and view live vote results across the ONEWALL community.',
  },
  saved: {
    title: 'ONEWALL – Saved Posts &amp; Private Collections',
    description:
      'Organize bookmarked feed posts, confessions, polls, marketplace listings, and community ideas into private saved collections on ONEWALL.',
  },
  'lost-found': {
    title: 'ONEWALL – Lost &amp; Found Community Board',
    description:
      'Report missing belongings or help return found items quickly with photos and location updates on the ONEWALL Lost &amp; Found board.',
  },
  reviewer: {
    title: 'ONEWALL – AI Reviewer, Quizzes, Flashcards &amp; Exam Prep',
    description:
      'Upload PDFs, Word docs, PowerPoint slides, notes, or study photos to build structured reviewers, interactive quizzes, flashcards, and practice exams.',
  },
  live: {
    title: 'ONEWALL – Live Streams, Mobile, Desktop &amp; OBS Studio',
    description:
      'Watch or broadcast live on ONEWALL from your phone camera, desktop screen up to 250 FPS, or OBS Studio via WHIP.',
  },
  profile: {
    title: 'ONEWALL – Member Profiles, Covers &amp; Friends',
    description:
      'Customize your ONEWALL profile photo or animated GIF, cover banner, bio, and @username while connecting with mutual friends and followers.',
  },
};

function renderRouteHtml(baseHtml: string, relPath: string): string {
  const cleanRel = relPath
    .replace(/\/index\.html$/, '/')
    .replace(/\.html$/, '');
  if (relPath === '404.html') {
    return baseHtml
      .replace(/<title>.*?<\/title>/, '<title>ONEWALL – Page Not Found (404)</title>')
      .replace(
        /<meta name="description" content="[^"]*" \/>/,
        '<meta name="description" content="This page could not be found on ONEWALL. Return to the community feed, messages, or active members." />',
      );
  }

  const sectionMatch = cleanRel.match(/\/apps\/([^/]+)/) || cleanRel.match(/^([^/]+)/);
  const section = sectionMatch ? sectionMatch[1].replace(/\.html$/, '') : 'feed';
  const meta = ROUTE_META[section] ?? ROUTE_META.feed;
  const cleanPath = cleanRel.replace(/^\/+|\/+$/g, '');
  const pageUrl = cleanPath
    ? `https://www.onewall.online/${cleanPath}`
    : 'https://www.onewall.online/';

  return baseHtml
    .replace(/<title>.*?<\/title>/, `<title>${meta.title}</title>`)
    .replace(
      /<link rel="canonical" href="[^"]*" \/>/,
      `<link rel="canonical" href="${pageUrl}" />`,
    )
    .replace(
      /<meta name="description" content="[^"]*" \/>/,
      `<meta name="description" content="${meta.description}" />`,
    )
    .replace(
      /<meta property="og:url" content="[^"]*" \/>/,
      `<meta property="og:url" content="${pageUrl}" />`,
    )
    .replace(
      /<meta property="og:title" content="[^"]*" \/>/,
      `<meta property="og:title" content="${meta.title}" />`,
    )
    .replace(
      /<meta property="og:description" content="[^"]*" \/>/,
      `<meta property="og:description" content="${meta.description}" />`,
    )
    .replace(
      /<meta name="twitter:url" content="[^"]*" \/>/,
      `<meta name="twitter:url" content="${pageUrl}" />`,
    )
    .replace(
      /<meta name="twitter:title" content="[^"]*" \/>/,
      `<meta name="twitter:title" content="${meta.title}" />`,
    )
    .replace(
      /<meta name="twitter:description" content="[^"]*" \/>/,
      `<meta name="twitter:description" content="${meta.description}" />`,
    );
}

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'offline.html',
          'favicon.ico',
          'favicon.svg',
          'apple-touch-icon.png',
          'onewallnewlogo.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: '/',
          name: 'ONEWALL',
          short_name: 'ONEWALL',
          description:
            'ONEWALL community hub featuring trending feed, 24h stories, Messenger DMs, private calls, Live streams, AI Reviewer, confessions, polls, and marketplace.',
          theme_color: '#6D102A',
          background_color: '#FCF9FA',
          display: 'standalone',
          orientation: 'any',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          skipWaiting: true,
          clientsClaim: true,
          maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }

          const indexHtml = path.resolve(distDir, 'index.html');
          if (fs.existsSync(indexHtml)) {
            const baseHtml = fs.readFileSync(indexHtml, 'utf8');
            const spaRoutes = [
              '404.html',
              'login.html',
              'login/index.html',
              'feed.html',
              'chat.html',
              'messages.html',
              'online.html',
              'live.html',
              'ai.html',
              'confessions.html',
              'polls.html',
              'saved.html',
              'marketplace.html',
              'suggestions.html',
              'lost-found.html',
              'groups.html',
              'events.html',
              'tutoring.html',
              'reviewer.html',
              'profile.html',
              'u/4/apps/index.html',
              'u/4/apps/chat.html',
              'u/4/apps/chat/index.html',
              'u/4/apps/messages.html',
              'u/4/apps/messages/index.html',
              'u/4/apps/online.html',
              'u/4/apps/online/index.html',
              'u/4/apps/live.html',
              'u/4/apps/live/index.html',
              'u/4/apps/ai.html',
              'u/4/apps/ai/index.html',
              'u/4/apps/feed.html',
              'u/4/apps/feed/index.html',
              'u/4/apps/confessions.html',
              'u/4/apps/confessions/index.html',
              'u/4/apps/polls.html',
              'u/4/apps/polls/index.html',
              'u/4/apps/saved.html',
              'u/4/apps/saved/index.html',
              'u/4/apps/marketplace.html',
              'u/4/apps/marketplace/index.html',
              'u/4/apps/suggestions.html',
              'u/4/apps/suggestions/index.html',
              'u/4/apps/lost-found.html',
              'u/4/apps/lost-found/index.html',
              'u/4/apps/reviewer.html',
              'u/4/apps/reviewer/index.html',
              'u/4/apps/profile.html',
              'u/4/apps/profile/index.html',
              'u/0/apps/index.html',
              'u/0/apps/chat.html',
              'u/0/apps/chat/index.html',
              'u/0/apps/messages.html',
              'u/0/apps/messages/index.html',
              'u/0/apps/online.html',
              'u/0/apps/online/index.html',
              'u/0/apps/live.html',
              'u/0/apps/live/index.html',
              'u/0/apps/ai.html',
              'u/0/apps/ai/index.html',
              'u/0/apps/feed.html',
              'u/0/apps/feed/index.html',
              'u/0/apps/confessions.html',
              'u/0/apps/confessions/index.html',
              'u/0/apps/polls.html',
              'u/0/apps/polls/index.html',
              'u/0/apps/saved.html',
              'u/0/apps/saved/index.html',
              'u/0/apps/marketplace.html',
              'u/0/apps/marketplace/index.html',
              'u/0/apps/suggestions.html',
              'u/0/apps/suggestions/index.html',
              'u/0/apps/lost-found.html',
              'u/0/apps/lost-found/index.html',
              'u/0/apps/reviewer.html',
              'u/0/apps/reviewer/index.html',
              'u/0/apps/profile.html',
              'u/0/apps/profile/index.html',
            ];
            for (const rel of spaRoutes) {
              const dest = path.resolve(distDir, rel);
              fs.mkdirSync(path.dirname(dest), {recursive: true});
              fs.writeFileSync(dest, renderRouteHtml(baseHtml, rel));
            }
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
