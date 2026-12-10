import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register the PWA service worker in production; in dev, clean up any stale dev-sw registrations
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    let hadController = Boolean(navigator.serviceWorker.controller);
    let isRefreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) {
        hadController = true;
        return;
      }
      if (isRefreshing) return;
      isRefreshing = true;
      window.location.reload();
    });

    let visibilityListenerAttached = false;
    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        void updateSW(true);
      },
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        const safeUpdate = () => {
          if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
          void registration.update().catch(() => {
            // Ignore transient network/proxy SW update errors
          });
        };
        safeUpdate();
        if (!visibilityListenerAttached) {
          visibilityListenerAttached = true;
          document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
              safeUpdate();
            }
          });
          window.addEventListener('focus', safeUpdate);
        }
      },
      onRegisterError() {
        // Ignore registration error in restricted preview frames
      },
    });
  } else {
    void navigator.serviceWorker
      .getRegistrations()
      .then((registrations) =>
        Promise.all(
          registrations.map((registration) => registration.unregister().catch(() => false)),
        ),
      )
      .catch(() => {});
  }
}

// Force the browser tab to immediately refresh and display the newest favicon
if (typeof document !== 'undefined') {
  const ts = Date.now();
  const icons = document.querySelectorAll<HTMLLinkElement>("link[rel*='icon']");
  icons.forEach((icon) => {
    const rawHref = icon.getAttribute('href');
    if (rawHref) {
      const base = rawHref.split('?')[0];
      icon.href = `${base}?v=${ts}`;
    }
  });
}

createRoot(document.getElementById('root')!).render(<App />);
