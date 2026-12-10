import type { User } from '@supabase/supabase-js';
import { AnimatePresence, MotionConfig } from 'motion/react';
import { useCallback, useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { NotFoundView } from './components/NotFoundView';
import { NotesWorkspace } from './components/NotesWorkspace';
import { OfflineScreen } from './components/OfflineScreen';
import { SplashScreen } from './components/SplashScreen';
import { ToastProvider } from './components/ToastProvider';
import {
  buildAppPath,
  consumePostLoginRedirectPath,
  getSavedAccountSlot,
  installBackNavigationGuard,
  isLoginRoute,
  isNotFoundRoute,
  isStatusRoute,
  LOGIN_PATH,
  parseAppRoute,
  savePostLoginRedirectPath,
  syncCleanUrl,
} from './lib/router';
import { syncSectionMetadata } from './lib/seo';
import { installMobileViewportLock } from './lib/mobileViewportLock';
import { StatusView } from './components/StatusView';
import { applyThemeMode, getStoredThemeMode } from './services/moderationService';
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

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [initialAuthError] = useState<string | null>(() => readOAuthErrorFromLocation());
  const [minSplashElapsed, setMinSplashElapsed] = useState<boolean>(() => {
    if (INITIAL_OAUTH_URL_FLAGS.hasAuthCallback) return true;
    if (typeof window === 'undefined') return false;
    try {
      const shown = window.sessionStorage.getItem('onewall_splash_shown_v1') === '1';
      return shown;
    } catch {
      return false;
    }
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

  useEffect(() => {
    applyThemeMode(getStoredThemeMode());
  }, []);

  useEffect(() => {
    return installMobileViewportLock();
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname;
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

  useEffect(() => {
    if (!user || notFoundPath) return;
    return installBackNavigationGuard();
  }, [user, notFoundPath]);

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
      const currentlyNotFound = isNotFoundRoute(
        window.location.pathname,
        window.location.search,
        window.location.hash,
      );
      if (currentlyNotFound && !forceFeedLanding) {
        setNotFoundPath(window.location.pathname);
        return;
      }
      setNotFoundPath(null);

      if (isStatusRoute(window.location.pathname)) {
        setIsStatusView(true);
        return;
      }
      setIsStatusView(false);

      if (!isAuthenticated) {
        savePostLoginRedirectPath(window.location.pathname, window.location.search);
        syncCleanUrl(LOGIN_PATH, 'replace');
        return;
      }

      const currentPath = window.location.pathname;
      const comingFromLoginOrRoot =
        isLoginRoute(currentPath) || currentPath === '/' || currentPath === '/index.html';
      const pendingRedirect = comingFromLoginOrRoot || forceFeedLanding
        ? consumePostLoginRedirectPath()
        : null;

      if (pendingRedirect) {
        const [rawPathname, rawSearch = ''] = pendingRedirect.split('?');
        const parsedPending = parseAppRoute(
          rawPathname,
          rawSearch ? `?${rawSearch}` : '',
        );
        const cleanPendingPath = buildAppPath({
          slot: parsedPending.slot,
          section: parsedPending.section,
          noteId: parsedPending.noteId,
        });
        syncCleanUrl(cleanPendingPath, 'replace');
        return;
      }

      const parsed = parseAppRoute(window.location.pathname, window.location.search);
      const nextSection =
        isLoginRoute(currentPath) ||
        (forceFeedLanding && !parsed.noteId && parsed.section !== 'profile')
          ? 'feed'
          : parsed.section;
      const cleanPath = buildAppPath({
        slot: parsed.slot,
        section: nextSection,
        noteId: isLoginRoute(currentPath) ? null : parsed.noteId,
      });
      syncCleanUrl(cleanPath, 'replace');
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
      syncSectionMetadata('status');
      return;
    }
    if (authReady && !user && !notFoundPath) {
      syncSectionMetadata('login');
    }
  }, [authReady, user, notFoundPath, isStatusView]);

  const handleNavigateFromNotFound = useCallback(
    (section: WorkspaceSection) => {
      if (!user) {
        syncCleanUrl(LOGIN_PATH, 'push');
        setNotFoundPath(null);
        return;
      }
      const slot = getSavedAccountSlot();
      const targetPath = buildAppPath({ slot, section, noteId: null });
      syncCleanUrl(targetPath, 'push');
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
                  onBackToLogin={() => {
                    setIsStatusView(false);
                    syncCleanUrl(LOGIN_PATH, 'push');
                  }}
                />
              ) : notFoundPath ? (
                <NotFoundView
                  key={`not-found-${notFoundPath}`}
                  pathname={notFoundPath}
                  isAuthenticated={Boolean(user)}
                  onNavigateSection={handleNavigateFromNotFound}
                  onGoBack={handleGoBackFromNotFound}
                />
              ) : user ? (
                <NotesWorkspace
                  key={`workspace-${user.id}`}
                  user={user}
                  onUserRefreshed={(freshUser) => setUser(freshUser)}
                />
              ) : (
                <LoginView key="login-view" initialError={initialAuthError} />
              )}
            </AnimatePresence>
          )}
        </ToastProvider>
      </ErrorBoundary>
    </MotionConfig>
  );
}
