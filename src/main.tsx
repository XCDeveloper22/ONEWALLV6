import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register the PWA service worker for offline shell & installability
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      void registration.update();
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          void registration.update();
        }
      });
    },
    onRegisterError() {
      // Ignore registration error in restricted preview frames
    },
  });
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
