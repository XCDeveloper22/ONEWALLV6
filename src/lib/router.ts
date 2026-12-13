import { type PublicInfoRouteKey, normalizePathname } from './seoConfig';

const SLOT_STORAGE_KEY = 'sulat_url_slot';
const POST_LOGIN_REDIRECT_KEY = 'onewall_post_login_redirect';
const DEFAULT_SLOT = '4';
export const LOGIN_PATH = '/login';
export const SIGNUP_PATH = '/signup';

const PUBLIC_INFO_ROUTE_SET = new Set<PublicInfoRouteKey>([
  'about',
  'help',
  'guidelines',
  'terms',
  'privacy',
  'contact',
]);

export interface ParsedAppRoute {
  slot: string;
  basePath: string;
  section:
    | 'chat'
    | 'messages'
    | 'online'
    | 'feed'
    | 'groups'
    | 'events'
    | 'tutoring'
    | 'confessions'
    | 'polls'
    | 'saved'
    | 'marketplace'
    | 'suggestions'
    | 'lost-found'
    | 'live'
    | 'reviewer'
    | 'ai'
    | 'games'
    | 'websites'
    | 'profile';
  noteId: string | null;
}

const VALID_SECTIONS = new Set([
  'chat',
  'messages',
  'online',
  'notes',
  'feed',
  'groups',
  'events',
  'tutoring',
  'confessions',
  'polls',
  'saved',
  'marketplace',
  'suggestions',
  'lost-found',
  'live',
  'reviewer',
  'ai',
  'games',
  'websites',
  'profile',
]);

const ROUTE_REGEX =
  /^\/u\/([a-zA-Z0-9_-]+)\/apps(?:\/(chat|messages|online|notes|feed|groups|events|tutoring|confessions|polls|saved|marketplace|suggestions|lost-found|live|reviewer|ai|games|websites|profile)(?:\/([a-zA-Z0-9._@-]+))?)?\/?$/;

const TOP_LEVEL_SECTION_REGEX =
  /^\/(chat|messages|online|notes|feed|groups|events|tutoring|confessions|polls|saved|marketplace|suggestions|lost-found|live|reviewer|ai|games|websites|profile)(?:\.html)?(?:\/([a-zA-Z0-9._@-]+))?\/?$/;

function hasOAuthParams(search = '', hash = ''): boolean {
  const combined = `${search}&${hash}`;
  return /(?:^|[?&#])(code|access_token|refresh_token|error|error_description)=/i.test(combined);
}

export function isLoginRoute(pathname: string): boolean {
  const cleanPath = normalizePathname(pathname);
  return cleanPath === '/login';
}

export function isSignupRoute(pathname: string): boolean {
  const cleanPath = normalizePathname(pathname);
  return cleanPath === '/signup';
}

export function isStatusRoute(pathname: string): boolean {
  const cleanPath = normalizePathname(pathname);
  return cleanPath === '/status';
}

export function getPublicInfoRouteKey(pathname: string): PublicInfoRouteKey | null {
  const cleanPath = normalizePathname(pathname);
  const slug = cleanPath.replace(/^\//, '') as PublicInfoRouteKey;
  return PUBLIC_INFO_ROUTE_SET.has(slug) ? slug : null;
}

export function isPublicSeoRoute(pathname: string): boolean {
  const cleanPath = normalizePathname(pathname);
  return (
    cleanPath === '/' ||
    isLoginRoute(cleanPath) ||
    isSignupRoute(cleanPath) ||
    isStatusRoute(cleanPath) ||
    getPublicInfoRouteKey(cleanPath) !== null
  );
}

export function isPrivateWorkspaceRoute(pathname: string): boolean {
  const cleanPath = normalizePathname(pathname);
  return ROUTE_REGEX.test(cleanPath) || TOP_LEVEL_SECTION_REGEX.test(cleanPath);
}

export function savePostLoginRedirectPath(pathname: string, search = ''): void {
  if (typeof window === 'undefined') return;
  const cleanPath = normalizePathname(pathname);
  if (
    cleanPath === '/' ||
    isPublicSeoRoute(cleanPath) ||
    isNotFoundRoute(cleanPath, search, '')
  ) {
    return;
  }
  try {
    window.sessionStorage.setItem(POST_LOGIN_REDIRECT_KEY, `${cleanPath}${search || ''}`);
  } catch {
    // Ignore storage access errors
  }
}

export function consumePostLoginRedirectPath(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const saved = window.sessionStorage.getItem(POST_LOGIN_REDIRECT_KEY);
    if (!saved) return null;
    window.sessionStorage.removeItem(POST_LOGIN_REDIRECT_KEY);
    const savedPath = saved.split('?')[0];
    if (saved.startsWith('/') && !isLoginRoute(savedPath) && !isSignupRoute(savedPath)) {
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  return null;
}

export function isNotFoundRoute(pathname: string, search = '', hash = ''): boolean {
  if (hasOAuthParams(search, hash)) {
    return false;
  }
  const cleanPath = normalizePathname(pathname);
  if (cleanPath === '/404') {
    return true;
  }
  if (isPublicSeoRoute(cleanPath)) {
    return false;
  }
  if (TOP_LEVEL_SECTION_REGEX.test(cleanPath)) {
    return false;
  }
  if (ROUTE_REGEX.test(cleanPath)) {
    return false;
  }
  return true;
}

export function navigateAppUrl(nextPath: string, mode: 'push' | 'replace' = 'push'): void {
  if (typeof window === 'undefined') return;
  syncCleanUrl(nextPath, mode);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

function mapRawSection(rawSection: string | undefined): ParsedAppRoute['section'] {
  if (!rawSection || !VALID_SECTIONS.has(rawSection)) return 'feed';
  return rawSection === 'notes'
    ? 'feed'
    : (rawSection as ParsedAppRoute['section']);
}

export function getSavedAccountSlot(): string {
  if (typeof window === 'undefined') return DEFAULT_SLOT;
  try {
    const saved = window.localStorage.getItem(SLOT_STORAGE_KEY);
    if (saved && /^[a-zA-Z0-9_-]+$/.test(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage access errors
  }
  return DEFAULT_SLOT;
}

export function saveAccountSlot(slot: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (/^[a-zA-Z0-9_-]+$/.test(slot)) {
      window.localStorage.setItem(SLOT_STORAGE_KEY, slot);
    }
  } catch {
    // Ignore storage access errors
  }
}

export function parseAppRoute(pathname: string, search = ''): ParsedAppRoute {
  const params = new URLSearchParams(search);
  const queryNoteId =
    params.get('msg') ||
    params.get('dm') ||
    params.get('note') ||
    params.get('post') ||
    params.get('item') ||
    params.get('stream') ||
    params.get('live') ||
    params.get('user') ||
    null;
  const match = pathname.match(ROUTE_REGEX);

  if (match) {
    const slot = match[1];
    saveAccountSlot(slot);
    const section = mapRawSection(match[2]);
    const noteId = match[3] ?? queryNoteId ?? null;
    return {
      slot,
      basePath: `/u/${slot}/apps`,
      section,
      noteId,
    };
  }

  const slot = getSavedAccountSlot();
  const topLevelMatch = pathname.match(TOP_LEVEL_SECTION_REGEX);
  if (topLevelMatch) {
    return {
      slot,
      basePath: `/u/${slot}/apps`,
      section: mapRawSection(topLevelMatch[1]),
      noteId: topLevelMatch[2] ?? queryNoteId,
    };
  }

  return {
    slot,
    basePath: `/u/${slot}/apps`,
    section: 'feed',
    noteId: queryNoteId,
  };
}

export function buildAppPath(options: {
  slot?: string;
  section?:
    | 'chat'
    | 'messages'
    | 'online'
    | 'feed'
    | 'groups'
    | 'events'
    | 'tutoring'
    | 'confessions'
    | 'polls'
    | 'saved'
    | 'marketplace'
    | 'suggestions'
    | 'lost-found'
    | 'live'
    | 'reviewer'
    | 'ai'
    | 'games'
    | 'websites'
    | 'profile';
  noteId?: string | null;
}): string {
  const slot = options.slot ?? getSavedAccountSlot();
  const base = `/u/${slot}/apps`;

  if (options.section === 'messages') {
    return options.noteId
      ? `${base}/messages?dm=${encodeURIComponent(options.noteId)}`
      : `${base}/messages`;
  }

  if (options.section === 'profile') {
    return options.noteId
      ? `${base}/profile?user=${encodeURIComponent(options.noteId)}`
      : `${base}/profile`;
  }

  if (options.section === 'online') {
    return options.noteId
      ? `${base}/online?user=${encodeURIComponent(options.noteId)}`
      : `${base}/online`;
  }

  if (options.section === 'feed') {
    return options.noteId
      ? `${base}/feed?post=${encodeURIComponent(options.noteId)}`
      : `${base}/feed`;
  }

  if (options.section === 'confessions') {
    return options.noteId
      ? `${base}/confessions?item=${encodeURIComponent(options.noteId)}`
      : `${base}/confessions`;
  }

  if (options.section === 'polls') {
    return options.noteId
      ? `${base}/polls?item=${encodeURIComponent(options.noteId)}`
      : `${base}/polls`;
  }

  if (options.section === 'groups') {
    return options.noteId
      ? `${base}/groups/${encodeURIComponent(options.noteId)}`
      : `${base}/groups`;
  }

  if (options.section === 'events') {
    return options.noteId
      ? `${base}/events/${encodeURIComponent(options.noteId)}`
      : `${base}/events`;
  }

  if (options.section === 'tutoring') {
    return options.noteId
      ? `${base}/tutoring/${encodeURIComponent(options.noteId)}`
      : `${base}/tutoring`;
  }

  if (options.section === 'saved') {
    return options.noteId
      ? `${base}/saved?item=${encodeURIComponent(options.noteId)}`
      : `${base}/saved`;
  }

  if (options.section === 'marketplace') {
    return options.noteId
      ? `${base}/marketplace?item=${encodeURIComponent(options.noteId)}`
      : `${base}/marketplace`;
  }

  if (options.section === 'suggestions') {
    return options.noteId
      ? `${base}/suggestions?item=${encodeURIComponent(options.noteId)}`
      : `${base}/suggestions`;
  }

  if (options.section === 'lost-found') {
    return options.noteId
      ? `${base}/lost-found?item=${encodeURIComponent(options.noteId)}`
      : `${base}/lost-found`;
  }

  if (options.section === 'live') {
    return options.noteId
      ? `${base}/live/${encodeURIComponent(options.noteId)}`
      : `${base}/live`;
  }

  if (options.section === 'reviewer') {
    return `${base}/reviewer`;
  }

  if (options.section === 'ai') {
    return `${base}/ai`;
  }

  if (options.section === 'games') {
    return options.noteId
      ? `${base}/games/${encodeURIComponent(options.noteId)}`
      : `${base}/games`;
  }

  if (options.section === 'websites') {
    return options.noteId
      ? `${base}/websites/${encodeURIComponent(options.noteId)}`
      : `${base}/websites`;
  }

  return options.noteId
    ? `${base}/chat?msg=${encodeURIComponent(options.noteId)}`
    : `${base}/chat`;
}

export interface OnewallHistoryState {
  onewallAppEntry: true;
  onewallRootGuard?: boolean;
  path: string;
}

export function syncCleanUrl(
  nextPath: string,
  mode: 'replace' | 'push' = 'replace',
): void {
  if (typeof window === 'undefined') return;
  const hasHash = window.location.href.includes('#');
  const currentFull = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  const currentState = window.history.state as Partial<OnewallHistoryState> | null;

  if (currentFull === nextPath && !hasHash && currentState?.onewallAppEntry) {
    return;
  }

  if (mode === 'push') {
    const nextState: OnewallHistoryState = {
      onewallAppEntry: true,
      path: nextPath,
    };
    window.history.pushState(nextState, '', nextPath);
  } else {
    const nextState: OnewallHistoryState = {
      onewallAppEntry: true,
      ...(currentState?.onewallRootGuard ? { onewallRootGuard: true } : {}),
      path: nextPath,
    };
    window.history.replaceState(nextState, '', nextPath);
  }
}

/**
 * Prevents the browser Back button from exiting ONEWALL straight back to the
 * browser's New Tab page. Arms a bottom sentinel entry (`onewallRootGuard`)
 * and promotes an active app entry on user interaction so Chromium treats it
 * as user-activated rather than skippable.
 */
export function installBackNavigationGuard(
  onHitRootGuard?: (feedPath: string) => void,
): () => void {
  if (typeof window === 'undefined') return () => {};

  const getCurrentFull = () =>
    `${window.location.pathname}${window.location.search}`;

  const getFeedFallback = () => {
    const parsed = parseAppRoute(window.location.pathname, window.location.search);
    return buildAppPath({
      slot: parsed.slot,
      section: 'feed',
      noteId: null,
    });
  };

  const armSentinelAndActiveEntry = () => {
    const state = window.history.state as Partial<OnewallHistoryState> | null;
    const currentFull = getCurrentFull();

    if (!state?.onewallAppEntry) {
      const rootState: OnewallHistoryState = {
        onewallAppEntry: true,
        onewallRootGuard: true,
        path: getFeedFallback(),
      };
      window.history.replaceState(rootState, '', currentFull);
      window.history.pushState(
        {
          onewallAppEntry: true,
          path: currentFull,
        } satisfies OnewallHistoryState,
        '',
        currentFull,
      );
      return;
    }

    if (state.onewallRootGuard) {
      window.history.pushState(
        {
          onewallAppEntry: true,
          path: currentFull,
        } satisfies OnewallHistoryState,
        '',
        currentFull,
      );
    }
  };

  armSentinelAndActiveEntry();

  const handleUserActivation = () => {
    const state = window.history.state as Partial<OnewallHistoryState> | null;
    if (!state?.onewallAppEntry || state.onewallRootGuard) {
      armSentinelAndActiveEntry();
    }
  };

  const handlePopState = (event: PopStateEvent) => {
    const state = event.state as Partial<OnewallHistoryState> | null;
    if (state?.onewallRootGuard) {
      const feedPath = getFeedFallback();
      window.history.pushState(
        {
          onewallAppEntry: true,
          path: feedPath,
        } satisfies OnewallHistoryState,
        '',
        feedPath,
      );
      onHitRootGuard?.(feedPath);
    }
  };

  window.addEventListener('pointerdown', handleUserActivation, {
    capture: true,
    passive: true,
  });
  window.addEventListener('keydown', handleUserActivation, {
    capture: true,
    passive: true,
  });
  window.addEventListener('touchstart', handleUserActivation, {
    capture: true,
    passive: true,
  });
  window.addEventListener('popstate', handlePopState);

  return () => {
    window.removeEventListener('pointerdown', handleUserActivation, {
      capture: true,
    });
    window.removeEventListener('keydown', handleUserActivation, {
      capture: true,
    });
    window.removeEventListener('touchstart', handleUserActivation, {
      capture: true,
    });
    window.removeEventListener('popstate', handlePopState);
  };
}
