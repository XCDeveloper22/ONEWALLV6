import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {VitePWA} from 'vite-plugin-pwa';
import {defineConfig} from 'vite';
import {
  applySeoToHtmlTemplate,
  PUBLIC_SEO_ROUTES,
  type PublicSeoRouteKey,
} from './src/lib/seoConfig';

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
          name: 'OneWall',
          short_name: 'OneWall',
          description:
            'OneWall is a social platform built for college students. Share posts, connect with fellow students, join communities, chat, and discover campus stories.',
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
          navigateFallbackDenylist: [/^\/api\//, /^\/promo\//, /^\/robots\.txt$/, /^\/sitemap\.xml$/, /^\/ads\.txt$/],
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
            {
              urlPattern:
                /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/feed-media\/.*\.(?:png|jpe?g|webp|gif|avif)(?:\?.*)?$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'onewall-feed-images-cache',
                expiration: {
                  maxEntries: 250,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/lh3\.googleusercontent\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'onewall-google-avatars-cache',
                expiration: {
                  maxEntries: 150,
                  maxAgeSeconds: 60 * 60 * 24 * 14,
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
      // Copies src/assets into dist/ and emits prerendered SEO HTML for public routes.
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

            // Prerender homepage dist/index.html with crawler-accessible semantic HTML + JSON-LD
            fs.writeFileSync(
              indexHtml,
              applySeoToHtmlTemplate(baseHtml, {routeKey: 'home'}),
            );

            // Prerender all public subpages cleanly (both /slug.html and /slug/index.html)
            const publicKeys = (Object.keys(PUBLIC_SEO_ROUTES) as PublicSeoRouteKey[]).filter(
              (key) => key !== 'home',
            );
            for (const routeKey of publicKeys) {
              const slug = PUBLIC_SEO_ROUTES[routeKey].path.replace(/^\/+/, '');
              const html = applySeoToHtmlTemplate(baseHtml, {routeKey});
              for (const rel of [`${slug}.html`, `${slug}/index.html`]) {
                const dest = path.resolve(distDir, rel);
                fs.mkdirSync(path.dirname(dest), {recursive: true});
                fs.writeFileSync(dest, html);
              }
            }

            // 404.html with noindex
            fs.writeFileSync(
              path.resolve(distDir, '404.html'),
              applySeoToHtmlTemplate(baseHtml, {isNotFound: true}),
            );

            // Private/authenticated SPA shells marked noindex, nofollow
            const privateSectionSlugs = [
              'feed',
              'chat',
              'messages',
              'online',
              'live',
              'confessions',
              'polls',
              'saved',
              'marketplace',
              'suggestions',
              'lost-found',
              'groups',
              'events',
              'tutoring',
              'research',
              'assistant',
              'profile',
            ];
            const privateHtml = applySeoToHtmlTemplate(baseHtml, {isPrivateNoIndex: true});
            const privateTargets: string[] = [
              ...privateSectionSlugs.map((s) => `${s}.html`),
              'u/4/apps/index.html',
              'u/0/apps/index.html',
              ...privateSectionSlugs.flatMap((s) => [
                `u/4/apps/${s}.html`,
                `u/4/apps/${s}/index.html`,
                `u/0/apps/${s}.html`,
                `u/0/apps/${s}/index.html`,
              ]),
            ];
            for (const rel of privateTargets) {
              const dest = path.resolve(distDir, rel);
              fs.mkdirSync(path.dirname(dest), {recursive: true});
              fs.writeFileSync(dest, privateHtml);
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
