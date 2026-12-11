import type { User } from '@supabase/supabase-js';
import { AnimatePresence, MotionConfig } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { NotFoundView } from './components/NotFoundView';
import { NotesWorkspace } from './components/NotesWorkspace';
import { OfflineScreen } from './components/OfflineScreen';
import { PublicPageView } from './components/PublicPageView';
import { SplashScreen } from './components/SplashScreen';
import { StatusView } from './components/StatusView';
import { ToastProvider } from './components/ToastProvider';
import { isOwnerEmail } from './lib/identity';
import { installMobileViewportLock } from './lib/mobileViewportLock';
import {
  buildAppPath,
  consumePostLoginRedirectPath,
  getPublicInfoRouteKey,
  getSavedAccountSlot,
  installBackNavigationGuard,
  isLoginRoute,
  isNotFoundRoute,
  isPublicSeoRoute,
  isSignupRoute,
  isStatusRoute,
  LOGIN_PATH,
  navigateAppUrl,
  parseAppRoute,
  savePostLoginRedirectPath,
  syncCleanUrl,
} from './lib/router';
import { syncNotFoundMetadata, syncPublicSeoMetadata } from './lib/seo';
import { normalizePathname } from './lib/seoConfig';
import {
  applyThemeMode,
  getStoredThemeMode,
  useGovernanceState,
} from './services/moderationService';
import { INITIAL_OAUTH_URL_FLAGS, supabase } from './supabaseClient';
import type { WorkspaceSection } from './types/presence';

function readOAuthErrorFromLocation(): string | null {
  if (INITIAL_OAUTH_URL_FLAGS.errorMessage) {
    return INITIAL_OAUTH_URL_FLAGS.errorMessage;
  }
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

function shouldSkipSplashForRouteOrBot(): boolean {
  if (INITIAL_OAUTH_URL_FLAGS.hasAuthCallback) return true;
  if (typeof window === 'undefined') return true;
  const pathname = window.location.pathname;
  if (
    getPublicInfoRouteKey(pathname) !== null ||
    isStatusRoute(pathname) ||
    isNotFoundRoute(pathname, window.location.search, window.location.hash)
  ) {
    return true;
  }
  if (typeof navigator !== 'undefined') {
    if (navigator.webdriver) return true;
    if (/bot|crawl|spider|google|bing|slurp|duckduckgo|baidu|yandex/i.test(navigator.userAgent)) {
      return true;
    }
  }
  try {
    return window.sessionStorage.getItem('onewall_splash_shown_v1') === '1';
  } catch {
    return false;
  }
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [initialAuthError] = useState<string | null>(() => readOAuthErrorFromLocation());
  const [minSplashElapsed, setMinSplashElapsed] = useState<boolean>(() =>
    shouldSkipSplashForRouteOrBot(),
  );
  const [currentPathname, setCurrentPathname] = useState<string>(() => {
    if (typeof window === 'undefined') return '/';
    return normalizePathname(window.location.pathname);
  });
  const [notFoundPath, setNotFoundPath] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return isNotFoundRoute(
      window.location.pathname,
      window.location.search,
      window.location.hash,
    )
      ? window.location.pathname
      : null;
  });
  const [isStatusView, setIsStatusView] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return isStatusRoute(window.location.pathname);
  });

  const isOwner = Boolean(isOwnerEmail(user?.email));
  const governance = useGovernanceState(isOwner);
  const mountTimeRef = useRef<number>(Date.now());
  const seenReloadNonceRef = useRef<string>('');

  useEffect(() => {
    const forced = governance.accessControl.forceThemeMode;
    if (forced === 'light' || forced === 'dark') {
      applyThemeMode(forced, false);
    } else {
      applyThemeMode(getStoredThemeMode(), false);
    }
  }, [governance.accessControl.forceThemeMode]);

  useEffect(() => {
    const nonce = governance.forceReloadNonce?.trim() || '';
    if (!nonce || typeof window === 'undefined') return;
    let storedNonce = '';
    try {
      storedNonce = window.localStorage.getItem('onewall_last_reload_nonce_v1') || '';
    } catch {
      // Ignore storage access errors
    }
    const isInitialHydration = Date.now() - mountTimeRef.current < 3000;
    if (isInitialHydration || !seenReloadNonceRef.current) {
      seenReloadNonceRef.current = nonce;
      try {
        window.localStorage.setItem('onewall_last_reload_nonce_v1', nonce);
      } catch {
        // Ignore
      }
      return;
    }
    if (nonce !== seenReloadNonceRef.current && nonce !== storedNonce) {
      seenReloadNonceRef.current = nonce;
      try {
        window.localStorage.setItem('onewall_last_reload_nonce_v1', nonce);
      } catch {
        // Ignore
      }
      if (!isOwner) {
        window.location.reload();
      }
    }
  }, [governance.forceReloadNonce, isOwner]);

  useEffect(() => {
    return installMobileViewportLock();
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname;
      const normalized = normalizePathname(path);
      setCurrentPathname(normalized);
      const nextNotFound = isNotFoundRoute(
        path,
        window.location.search,
        window.location.hash,
      );
      setNotFoundPath(nextNotFound ? path : null);
      setIsStatusView(isStatusRoute(path));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const publicInfoRouteKey = getPublicInfoRouteKey(currentPathname);

  useEffect(() => {
    if (!user || notFoundPath || isStatusView || publicInfoRouteKey) return;
    return installBackNavigationGuard();
  }, [user, notFoundPath, isStatusView, publicInfoRouteKey]);

  useEffect(() => {
    let active = true;
    let hadAuthenticatedUser = false;
    const failsafeTimer = window.setTimeout(() => {
      if (active) {
        setAuthReady(true);
      }
    }, 4500);

    const normalizeCurrentRoute = (
      forceFeedLanding = false,
      isAuthenticated = false,
    ) => {
      const rawPathname = window.location.pathname;
      const normalizedPath = normalizePathname(rawPathname);
      setCurrentPathname(normalizedPath);

      const currentlyNotFound = isNotFoundRoute(
        rawPathname,
        window.location.search,
        window.location.hash,
      );
      if (currentlyNotFound && !forceFeedLanding) {
        setNotFoundPath(rawPathname);
        return;
      }
      setNotFoundPath(null);

      if (isStatusRoute(rawPathname)) {
        setIsStatusView(true);
        return;
      }
      setIsStatusView(false);

      if (getPublicInfoRouteKey(rawPathname) !== null && !forceFeedLanding) {
        if (rawPathname !== normalizedPath && !window.location.search) {
          syncCleanUrl(normalizedPath, 'replace');
        }
        return;
      }

      if (!isAuthenticated) {
        if (isPublicSeoRoute(rawPathname)) {
          if (
            rawPathname !== normalizedPath &&
            !INITIAL_OAUTH_URL_FLAGS.hasAuthCallback &&
            !window.location.search
          ) {
            syncCleanUrl(normalizedPath, 'replace');
          }
          return;
        }
        savePostLoginRedirectPath(rawPathname, window.location.search);
        syncCleanUrl(LOGIN_PATH, 'replace');
        setCurrentPathname(LOGIN_PATH);
        return;
      }

      const comingFromLoginOrRoot =
        isLoginRoute(rawPathname) ||
        isSignupRoute(rawPathname) ||
        rawPathname === '/' ||
        rawPathname === '/index.html';
      const pendingRedirect = comingFromLoginOrRoot || forceFeedLanding
        ? consumePostLoginRedirectPath()
        : null;

      if (pendingRedirect) {
        const [rawPendingPath, rawSearch = ''] = pendingRedirect.split('?');
        const parsedPending = parseAppRoute(
          rawPendingPath,
          rawSearch ? `?${rawSearch}` : '',
        );
        const cleanPendingPath = buildAppPath({
          slot: parsedPending.slot,
          section: parsedPending.section,
          noteId: parsedPending.noteId,
        });
        syncCleanUrl(cleanPendingPath, 'replace');
        setCurrentPathname(normalizePathname(cleanPendingPath));
        return;
      }

      const parsed = parseAppRoute(rawPathname, window.location.search);
      const nextSection =
        isLoginRoute(rawPathname) ||
        isSignupRoute(rawPathname) ||
        (forceFeedLanding && !parsed.noteId && parsed.section !== 'profile')
          ? 'feed'
          : parsed.section;
      const cleanPath = buildAppPath({
        slot: parsed.slot,
        section: nextSection,
        noteId: isLoginRoute(rawPathname) || isSignupRoute(rawPathname) ? null : parsed.noteId,
      });
      syncCleanUrl(cleanPath, 'replace');
      setCurrentPathname(normalizePathname(cleanPath));
    };

    void supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;
        window.clearTimeout(failsafeTimer);
        const session = error ? null : data.session;
        const sessionUser = session?.user ?? null;
        hadAuthenticatedUser = Boolean(sessionUser);
        setUser(sessionUser);
        setAuthReady(true);
        normalizeCurrentRoute(false, Boolean(sessionUser));
      })
      .catch(() => {
        if (!active) return;
        window.clearTimeout(failsafeTimer);
        hadAuthenticatedUser = false;
        setUser(null);
        setAuthReady(true);
        normalizeCurrentRoute(false, false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      window.clearTimeout(failsafeTimer);
      const nextUser = session?.user ?? null;
      const isFreshSignIn = event === 'SIGNED_IN' && !hadAuthenticatedUser && Boolean(nextUser);
      hadAuthenticatedUser = Boolean(nextUser);
      setUser(nextUser);
      setAuthReady(true);

      const hasAuthParams =
        INITIAL_OAUTH_URL_FLAGS.hasAuthCallback ||
        window.location.href.includes('#') ||
        window.location.search.includes('code=') ||
        window.location.search.includes('error=');
      if (
        event === 'SIGNED_OUT' ||
        isFreshSignIn ||
        hasAuthParams ||
        event === 'USER_UPDATED'
      ) {
        normalizeCurrentRoute(isFreshSignIn, Boolean(nextUser));
      }
    });

    return () => {
      active = false;
      window.clearTimeout(failsafeTimer);
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (minSplashElapsed) {
      if (typeof window !== 'undefined') {
        try {
          window.sessionStorage.setItem('onewall_splash_shown_v1', '1');
        } catch {
          // Ignore
        }
      }
      return;
    }
    const timer = window.setTimeout(() => {
      setMinSplashElapsed(true);
      if (typeof window !== 'undefined') {
        try {
          window.sessionStorage.setItem('onewall_splash_shown_v1', '1');
        } catch {
          // Ignore
        }
      }
    }, 3600);
    return () => window.clearTimeout(timer);
  }, [minSplashElapsed]);

  useEffect(() => {
    if (isStatusView) {
      syncPublicSeoMetadata('status');
      return;
    }
    if (publicInfoRouteKey) {
      syncPublicSeoMetadata(publicInfoRouteKey);
      return;
    }
    if (notFoundPath) {
      syncNotFoundMetadata();
      return;
    }
    if (authReady && !user) {
      if (isSignupRoute(currentPathname)) {
        syncPublicSeoMetadata('signup');
      } else if (isLoginRoute(currentPathname)) {
        syncPublicSeoMetadata('login');
      } else {
        syncPublicSeoMetadata('home');
      }
    }
  }, [authReady, user, notFoundPath, isStatusView, publicInfoRouteKey, currentPathname]);

  const handlePublicNavigate = useCallback(
    (path: string) => {
      const normalized = normalizePathname(path);
      if (user && (normalized === '/' || normalized === '/login' || normalized === '/signup')) {
        const slot = getSavedAccountSlot();
        const feedPath = buildAppPath({ slot, section: 'feed', noteId: null });
        navigateAppUrl(feedPath, 'push');
        return;
      }
      navigateAppUrl(path, 'push');
    },
    [user],
  );

  const handleNavigateFromNotFound = useCallback(
    (section: WorkspaceSection) => {
      if (!user) {
        navigateAppUrl('/', 'push');
        setNotFoundPath(null);
        return;
      }
      const slot = getSavedAccountSlot();
      const targetPath = buildAppPath({ slot, section, noteId: null });
      navigateAppUrl(targetPath, 'push');
      setNotFoundPath(null);
    },
    [user],
  );

  const handleGoBackFromNotFound = useCallback(() => {
    if (window.history.length > 1) {
      window.history.back();
      return;
    }
    handleNavigateFromNotFound('feed');
  }, [handleNavigateFromNotFound]);

  const showSplash = !authReady || !minSplashElapsed;
  const authModeFromRoute = isSignupRoute(currentPathname)
    ? 'signup'
    : isLoginRoute(currentPathname)
      ? 'login'
      : null;

  return (
    <MotionConfig reducedMotion="never">
      <ErrorBoundary>
        <ToastProvider>
          <OfflineScreen />
          {showSplash && <SplashScreen onComplete={() => setMinSplashElapsed(true)} />}

          {authReady && (
            <AnimatePresence mode="wait">
              {isStatusView ? (
                <StatusView
                  key="status-view"
                  onBackToLogin={() => handlePublicNavigate(user ? '/u/4/apps/feed' : '/')}
                  onNavigate={handlePublicNavigate}
                />
              ) : publicInfoRouteKey ? (
                <PublicPageView
                  key={`public-${publicInfoRouteKey}`}
                  routeKey={publicInfoRouteKey}
                  isAuthenticated={Boolean(user)}
                  onNavigate={handlePublicNavigate}
                />
              ) : notFoundPath ? (
                <NotFoundView
                  key={`not-found-${notFoundPath}`}
                  pathname={notFoundPath}
                  isAuthenticated={Boolean(user)}
                  onNavigateSection={handleNavigateFromNotFound}
                  onNavigatePath={handlePublicNavigate}
                  onGoBack={handleGoBackFromNotFound}
                />
              ) : user ? (
                <NotesWorkspace
                  key={`workspace-${user.id}`}
                  user={user}
                  onUserRefreshed={(freshUser) => setUser(freshUser)}
                />
              ) : (
                <LoginView
                  key="login-view"
                  initialError={initialAuthError}
                  initialAuthMode={authModeFromRoute}
                  onNavigatePath={handlePublicNavigate}
                />
              )}
            </AnimatePresence>
          )}
        </ToastProvider>
      </ErrorBoundary>
    </MotionConfig>
  );
}
