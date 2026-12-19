export const CANONICAL_ORIGIN = 'https://onewall.online';
export const BRAND_NAME = 'OneWall';
export const BRAND_DESCRIPTION =
  'A social platform and digital community for college students.';
export const OG_IMAGE_URL = `${CANONICAL_ORIGIN}/og-image.jpg?v=7`;
export const LOGO_URL = `${CANONICAL_ORIGIN}/onewallnewlogo.png?v=8`;

export type PublicInfoRouteKey =
  | 'about'
  | 'help'
  | 'guidelines'
  | 'terms'
  | 'privacy'
  | 'contact';

export type PublicSeoRouteKey =
  | 'home'
  | 'login'
  | 'signup'
  | 'status'
  | PublicInfoRouteKey;

export interface PublicSeoRouteMeta {
  key: PublicSeoRouteKey;
  path: string;
  canonicalUrl: string;
  title: string;
  description: string;
  h1: string;
  lead: string;
  breadcrumbName: string;
  robots: 'index, follow' | 'noindex, nofollow';
  crawlableSections: ReadonlyArray<{ heading: string; paragraphs: ReadonlyArray<string> }>;
}

export interface PublicNavLink {
  href: string;
  label: string;
}

export const PUBLIC_PRIMARY_NAV_LINKS: ReadonlyArray<PublicNavLink> = [
  { href: '/about', label: 'About OneWall' },
  { href: '/help', label: 'Help Center' },
  { href: '/guidelines', label: 'Community Guidelines' },
  { href: '/contact', label: 'Contact OneWall' },
  { href: '/status', label: 'System Status' },
];

export const PUBLIC_AUTH_NAV_LINKS: ReadonlyArray<PublicNavLink> = [
  { href: '/login', label: 'Log in' },
  { href: '/signup', label: 'Sign up' },
];

export const PUBLIC_FOOTER_LINKS: ReadonlyArray<PublicNavLink> = [
  { href: '/', label: 'Home' },
  { href: '/about', label: 'About OneWall' },
  { href: '/help', label: 'OneWall Help Center' },
  { href: '/guidelines', label: 'Community Guidelines' },
  { href: '/terms', label: 'Terms of Service' },
  { href: '/privacy', label: 'Privacy Policy' },
  { href: '/contact', label: 'Contact OneWall' },
  { href: '/status', label: 'OneWall System Status' },
  { href: '/login', label: 'Log in to OneWall' },
  { href: '/signup', label: 'Create your OneWall account' },
];

export const PUBLIC_SEO_ROUTES: Record<PublicSeoRouteKey, PublicSeoRouteMeta> = {
  home: {
    key: 'home',
    path: '/',
    canonicalUrl: `${CANONICAL_ORIGIN}/`,
    title: 'OneWall – Student Community & Campus Social Network',
    description:
      'OneWall is a social platform built for college students. Share posts, connect with fellow students, join communities, chat, and discover campus stories.',
    h1: 'A campus space for students.',
    lead:
      'Post with your name or a codename, chat with your school in real time, and build or host campus projects on OneWall.',
    breadcrumbName: 'Home',
    robots: 'index, follow',
    crawlableSections: [
      {
        heading: 'What you can do on OneWall',
        paragraphs: [
          'OneWall is a social platform and digital community for college students. Share posts on the campus wall, read 24-hour stories, join study circles, and connect with peers across your school.',
        ],
      },
      {
        heading: 'Community Feed, Real-Time Chat, and Campus Hosting',
        paragraphs: [
          'Switch seamlessly between public posting and anonymous confessions, jump into World Chat or direct messages, explore live community polls and marketplace listings, and publish student web projects.',
        ],
      },
    ],
  },
  login: {
    key: 'login',
    path: '/login',
    canonicalUrl: `${CANONICAL_ORIGIN}/login`,
    title: 'Log in to OneWall – Student Community & Campus Social Network',
    description:
      'Log in to your OneWall account with Google to access your student community feed, campus chats, 24-hour stories, and study hub.',
    h1: 'Log in to OneWall',
    lead: 'Sign back in quickly with your Google account to join your campus conversations.',
    breadcrumbName: 'Log in',
    robots: 'index, follow',
    crawlableSections: [
      {
        heading: 'Sign in with Google',
        paragraphs: [
          'OneWall uses secure Google authentication so college students can access the campus wall, World Chat, direct messages, and study resources without managing an extra password.',
        ],
      },
    ],
  },
  signup: {
    key: 'signup',
    path: '/signup',
    canonicalUrl: `${CANONICAL_ORIGIN}/signup`,
    title: 'Create your OneWall account – Student Community & Campus Network',
    description:
      'Sign up for OneWall with Google to share campus posts, join college communities, chat with fellow students, and discover campus stories.',
    h1: 'Create your OneWall account',
    lead: 'Join your college student community using your Google account — no password required.',
    breadcrumbName: 'Sign up',
    robots: 'index, follow',
    crawlableSections: [
      {
        heading: 'Join the OneWall Student Community',
        paragraphs: [
          'Create your OneWall account in seconds using Google sign-in. Customize your display name, username, and privacy preferences right after joining.',
        ],
      },
    ],
  },
  about: {
    key: 'about',
    path: '/about',
    canonicalUrl: `${CANONICAL_ORIGIN}/about`,
    title: 'About OneWall – Student Community & Campus Social Network',
    description:
      'Learn about OneWall, a social platform and digital community built for college students to share thoughts, connect with peers, and discover campus stories.',
    h1: 'About OneWall',
    lead:
      'OneWall is a social platform and digital community for college students, built around the idea that every voice deserves a place to be heard.',
    breadcrumbName: 'About OneWall',
    robots: 'index, follow',
    crawlableSections: [
      {
        heading: 'Our Mission & Purpose',
        paragraphs: [
          'OneWall brings college students together in one welcoming space to share posts, discover campus stories, join topic-based communities, collaborate on studies, and chat in real time.',
          'Created by XCDevs as an independent student-focused platform, OneWall emphasizes expression, community connection, respect, privacy, and continuous improvement.',
        ],
      },
    ],
  },
  help: {
    key: 'help',
    path: '/help',
    canonicalUrl: `${CANONICAL_ORIGIN}/help`,
    title: 'OneWall Help Center – Account, Privacy & Community Support',
    description:
      'Explore the OneWall Help Center for guides on Google sign-in, anonymous posting, campus chats, study circles, and safety controls.',
    h1: 'OneWall Help Center',
    lead:
      'Find answers to common questions about joining OneWall, posting publicly or anonymously, messaging, and managing your account privacy.',
    breadcrumbName: 'Help Center',
    robots: 'index, follow',
    crawlableSections: [
      {
        heading: 'Getting Started & Safety Controls',
        paragraphs: [
          'Sign in with Google on the Login or Sign Up page to customize your profile, post on the community feed, or join World Chat. Every post and conversation includes report, mute, and block controls.',
        ],
      },
    ],
  },
  guidelines: {
    key: 'guidelines',
    path: '/guidelines',
    canonicalUrl: `${CANONICAL_ORIGIN}/guidelines`,
    title: 'Community Guidelines – OneWall',
    description:
      'Read the OneWall Community Guidelines to keep college student discussions, anonymous posts, and campus chats respectful, safe, and constructive.',
    h1: 'Community Guidelines',
    lead:
      'OneWall thrives on respectful, constructive student conversations. Follow these core standards across posts, comments, chats, and marketplace listings.',
    breadcrumbName: 'Community Guidelines',
    robots: 'index, follow',
    crawlableSections: [
      {
        heading: 'Standards for Every Member',
        paragraphs: [
          'Treat fellow students with respect, avoid harassment or hate speech, keep public spaces free of spam and scams, and use anonymous mode responsibly.',
        ],
      },
    ],
  },
  terms: {
    key: 'terms',
    path: '/terms',
    canonicalUrl: `${CANONICAL_ORIGIN}/terms`,
    title: 'Terms of Service – OneWall',
    description:
      'Review the Terms of Service governing accounts, user content ownership, and acceptable community use on OneWall.',
    h1: 'Terms of Service',
    lead:
      'These Terms of Service outline the rules and responsibilities for using OneWall web and mobile community services.',
    breadcrumbName: 'Terms of Service',
    robots: 'index, follow',
    crawlableSections: [
      {
        heading: 'Accounts, Content & Platform Rules',
        paragraphs: [
          'By using OneWall, you agree to abide by our Community Guidelines, respect intellectual property rights, and maintain appropriate conduct across feeds, chats, and study spaces.',
        ],
      },
    ],
  },
  privacy: {
    key: 'privacy',
    path: '/privacy',
    canonicalUrl: `${CANONICAL_ORIGIN}/privacy`,
    title: 'Privacy Policy – OneWall',
    description:
      'Understand how OneWall handles authentication data, profile settings, privacy controls, and encrypted database storage for college students.',
    h1: 'Privacy Policy',
    lead:
      'Your privacy matters. Learn what account data OneWall collects, how it is protected, and how you control your visibility.',
    breadcrumbName: 'Privacy Policy',
    robots: 'index, follow',
    crawlableSections: [
      {
        heading: 'Data Collection & Protection',
        paragraphs: [
          'OneWall uses Google authentication via Supabase Auth and Row Level Security policies over encrypted HTTPS connections to safeguard member profiles, posts, and messages.',
        ],
      },
    ],
  },
  contact: {
    key: 'contact',
    path: '/contact',
    canonicalUrl: `${CANONICAL_ORIGIN}/contact`,
    title: 'Contact OneWall – Support, Feedback & Community Channels',
    description:
      'Contact the OneWall team for student support, safety concerns, feedback, or connect through official OneWall community channels.',
    h1: 'Contact OneWall',
    lead:
      'Reach out to the OneWall team for support questions, moderation concerns, campus feedback, or partnership inquiries.',
    breadcrumbName: 'Contact OneWall',
    robots: 'index, follow',
    crawlableSections: [
      {
        heading: 'Support & Official Channels',
        paragraphs: [
          'Email our team at support@onewall.online, visit the Help Center for quick guides, or connect with our moderators on our official Discord and Facebook community pages.',
        ],
      },
    ],
  },
  status: {
    key: 'status',
    path: '/status',
    canonicalUrl: `${CANONICAL_ORIGIN}/status`,
    title: 'OneWall System Status – Live Service & Uptime',
    description:
      'Monitor real-time operational health, uptime history, database sync, and edge availability for OneWall.',
    h1: 'OneWall System Status',
    lead:
      'Live operational availability and performance monitoring across OneWall web modules, realtime sync, media storage, and authentication.',
    breadcrumbName: 'System Status',
    robots: 'index, follow',
    crawlableSections: [
      {
        heading: 'Platform Availability',
        paragraphs: [
          'Check current uptime and latency across OneWall web applications, Supabase database sync, authentication gateway, media storage, and live streaming services.',
        ],
      },
    ],
  },
};

export function normalizePathname(pathname: string): string {
  const clean = pathname.split('?')[0].split('#')[0].trim() || '/';
  const withoutTrailing = clean.length > 1 ? clean.replace(/\/+$/, '') : clean;
  if (withoutTrailing === '/index.html') return '/';
  if (withoutTrailing.endsWith('.html')) {
    return withoutTrailing.slice(0, -5) || '/';
  }
  return withoutTrailing;
}

export function resolvePublicSeoRouteKey(pathname: string): PublicSeoRouteKey | null {
  const clean = normalizePathname(pathname);
  if (clean === '/') return 'home';
  if (clean === '/login') return 'login';
  if (clean === '/signup') return 'signup';
  if (clean === '/about') return 'about';
  if (clean === '/help') return 'help';
  if (clean === '/guidelines') return 'guidelines';
  if (clean === '/terms') return 'terms';
  if (clean === '/privacy') return 'privacy';
  if (clean === '/contact') return 'contact';
  if (clean === '/status') return 'status';
  return null;
}

export function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function buildPublicJsonLdGraph(routeKey: PublicSeoRouteKey): Record<string, unknown> {
  const meta = PUBLIC_SEO_ROUTES[routeKey];
  const graph: Array<Record<string, unknown>> = [
    {
      '@type': 'Organization',
      '@id': `${CANONICAL_ORIGIN}/#organization`,
      name: BRAND_NAME,
      url: `${CANONICAL_ORIGIN}/`,
      logo: {
        '@type': 'ImageObject',
        url: LOGO_URL,
      },
      description: BRAND_DESCRIPTION,
      sameAs: [
        'https://www.facebook.com/Onewallcommunity/',
        'https://discord.gg/ftY4z8RsHq',
      ],
    },
    {
      '@type': 'WebSite',
      '@id': `${CANONICAL_ORIGIN}/#website`,
      url: `${CANONICAL_ORIGIN}/`,
      name: BRAND_NAME,
      description: PUBLIC_SEO_ROUTES.home.description,
      publisher: {
        '@id': `${CANONICAL_ORIGIN}/#organization`,
      },
    },
    {
      '@type': 'WebPage',
      '@id': `${meta.canonicalUrl}#webpage`,
      url: meta.canonicalUrl,
      name: meta.title,
      description: meta.description,
      isPartOf: {
        '@id': `${CANONICAL_ORIGIN}/#website`,
      },
      about: {
        '@id': `${CANONICAL_ORIGIN}/#organization`,
      },
    },
  ];

  if (routeKey !== 'home') {
    graph.push({
      '@type': 'BreadcrumbList',
      '@id': `${meta.canonicalUrl}#breadcrumb`,
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Home',
          item: `${CANONICAL_ORIGIN}/`,
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: meta.breadcrumbName,
          item: meta.canonicalUrl,
        },
      ],
    });
  }

  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
}

export function buildCrawlerFallbackHtml(routeKey: PublicSeoRouteKey): string {
  const meta = PUBLIC_SEO_ROUTES[routeKey];
  const navLinksHtml = PUBLIC_PRIMARY_NAV_LINKS.concat(PUBLIC_AUTH_NAV_LINKS)
    .map(
      (link) =>
        `<a href="${escapeHtmlAttr(link.href)}" style="margin-right:16px;">${escapeHtmlText(link.label)}</a>`,
    )
    .join('');

  const footerLinksHtml = PUBLIC_FOOTER_LINKS.map(
    (link) =>
      `<a href="${escapeHtmlAttr(link.href)}" style="margin-right:16px;">${escapeHtmlText(link.label)}</a>`,
  ).join('');

  const sectionsHtml = meta.crawlableSections
    .map(
      (sec) =>
        `<section><h2>${escapeHtmlText(sec.heading)}</h2>${sec.paragraphs
          .map((p) => `<p>${escapeHtmlText(p)}</p>`)
          .join('')}</section>`,
    )
    .join('');

  return `<div data-onewall-ssr="true" style="max-width:960px;margin:0 auto;padding:24px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <header>
    <a href="/"><strong>OneWall</strong></a>
    <nav aria-label="Primary navigation" style="margin-top:12px;">${navLinksHtml}</nav>
  </header>
  <main style="margin-top:32px;">
    <h1>${escapeHtmlText(meta.h1)}</h1>
    <p>${escapeHtmlText(meta.lead)}</p>
    ${sectionsHtml}
  </main>
  <footer style="margin-top:40px;padding-top:16px;border-top:1px solid #e5e7eb;">
    <nav aria-label="Footer navigation">${footerLinksHtml}</nav>
    <p>${escapeHtmlText(BRAND_NAME)} — ${escapeHtmlText(BRAND_DESCRIPTION)}</p>
  </footer>
</div>`;
}

export function applySeoToHtmlTemplate(
  baseHtml: string,
  options: {
    routeKey?: PublicSeoRouteKey | null;
    isNotFound?: boolean;
    isPrivateNoIndex?: boolean;
  },
): string {
  const isNotFound = Boolean(options.isNotFound);
  const isPrivateNoIndex = Boolean(options.isPrivateNoIndex);
  const meta = options.routeKey ? PUBLIC_SEO_ROUTES[options.routeKey] : null;

  const title = isNotFound
    ? 'OneWall – Page Not Found (404)'
    : isPrivateNoIndex
      ? 'OneWall – Student Community Workspace'
      : meta?.title ?? PUBLIC_SEO_ROUTES.home.title;

  const description = isNotFound
    ? 'The requested OneWall page could not be found. Visit the OneWall homepage, Help Center, or About page.'
    : isPrivateNoIndex
      ? BRAND_DESCRIPTION
      : meta?.description ?? PUBLIC_SEO_ROUTES.home.description;

  const canonicalUrl = isNotFound || isPrivateNoIndex
    ? `${CANONICAL_ORIGIN}/`
    : meta?.canonicalUrl ?? `${CANONICAL_ORIGIN}/`;

  const robots = isNotFound || isPrivateNoIndex ? 'noindex, nofollow' : meta?.robots ?? 'index, follow';

  const jsonLd = !isNotFound && !isPrivateNoIndex && options.routeKey
    ? JSON.stringify(buildPublicJsonLdGraph(options.routeKey))
    : JSON.stringify(buildPublicJsonLdGraph('home'));

  let out = baseHtml
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtmlText(title)}</title>`)
    .replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="description" content="${escapeHtmlAttr(description)}" />`,
    )
    .replace(
      /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
      `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`,
    )
    .replace(
      /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />`,
    )
    .replace(
      /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:title" content="${escapeHtmlAttr(title)}" />`,
    )
    .replace(
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:description" content="${escapeHtmlAttr(description)}" />`,
    )
    .replace(
      /<meta\s+name="twitter:url"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:url" content="${escapeHtmlAttr(canonicalUrl)}" />`,
    )
    .replace(
      /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:title" content="${escapeHtmlAttr(title)}" />`,
    )
    .replace(
      /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:description" content="${escapeHtmlAttr(description)}" />`,
    );

  if (/<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i.test(out)) {
    out = out.replace(
      /<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="robots" content="${escapeHtmlAttr(robots)}" />`,
    );
  } else {
    out = out.replace(
      /<\/head>/i,
      `  <meta name="robots" content="${escapeHtmlAttr(robots)}" />\n  </head>`,
    );
  }

  out = out.replace(
    /<script\s+type="application\/ld\+json">[\s\S]*?<\/script>/i,
    `<script type="application/ld+json">${jsonLd}</script>`,
  );

  // Keep #root empty so the unstyled SEO fallback never flashes on refresh or Ctrl+R.
  out = out.replace(/<div\s+id="root"\s*>[\s\S]*?<\/div>/i, '<div id="root"></div>');
  out = out.replace(/<noscript\s+data-onewall-noscript="true"\s*>[\s\S]*?<\/noscript>/i, '');

  if (!isNotFound && !isPrivateNoIndex && options.routeKey) {
    const noscriptFallback = `<noscript data-onewall-noscript="true">${buildCrawlerFallbackHtml(options.routeKey)}</noscript>`;
    out = out.replace(/<div id="root"><\/div>/i, `<div id="root"></div>\n    ${noscriptFallback}`);
  }

  return out;
}
