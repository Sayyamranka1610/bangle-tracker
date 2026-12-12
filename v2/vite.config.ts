import { defineConfig, type Plugin } from 'vite';
import { readFileSync } from 'node:fs';

// The karigar's phone page and the look-alike list are shared with the current
// app (one copy, in the repo root), so links already sent keep working.
const shared: Record<string, string> = {
  'k/index.html': '../k/index.html',
  'karigar-similar.json': '../karigar-similar.json',
};
const karigarFiles = (): Plugin => ({
  name: 'karigar-files',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const path = (req.url ?? '').split('?')[0].replace(/^\//, '').replace(/^k\/?$/, 'k/index.html');
      if (!shared[path]) return next();
      res.setHeader('Content-Type', path.endsWith('.json') ? 'application/json' : 'text/html; charset=utf-8');
      res.end(readFileSync(new URL(shared[path], import.meta.url)));
    });
  },
  generateBundle() {
    for (const [fileName, source] of Object.entries(shared)) {
      this.emitFile({ type: 'asset', fileName, source: readFileSync(new URL(source, import.meta.url)) });
    }
  },
});
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    karigarFiles(),
    VitePWA({
      registerType: 'autoUpdate',
      // Inline service worker strategy — no separate sw.js file to manage
      injectRegister: 'auto',
      workbox: {
        // Cache the app shell
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // Never cache Firebase RTDB calls
        navigateFallback: 'index.html',
        // The karigar page is its own page, not a screen of the app.
        navigateFallbackDenylist: [/^\/k(\/|$)/],
        runtimeCaching: [
          {
            // Firebase RTDB — network only, never cache
            urlPattern: /^https:\/\/bangle-tracker-default-rtdb\.firebaseio\.com\/.*/i,
            handler: 'NetworkOnly',
          },
          {
            // R2 images — cache first with 30-day expiry
            urlPattern: /^https:\/\/pub-0df3d745e87346ad8148f93b28cc4bac\.r2\.dev\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'bangle-r2-images-v1',
              expiration: { maxAgeSeconds: 60 * 60 * 24 * 30, maxEntries: 200 },
            },
          },
          {
            // Google Fonts — cache first
            urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i,
            handler: 'CacheFirst',
            options: { cacheName: 'bangle-fonts-v1', expiration: { maxAgeSeconds: 60 * 60 * 24 * 365 } },
          },
        ],
      },
      manifest: {
        name: 'Siddhi Bangle Tracker',
        short_name: 'Bangle Tracker',
        description: 'Production management dashboard for Siddhi Bangles',
        theme_color: '#534AB7',
        background_color: '#0f0e1a',
        display: 'standalone',
        orientation: 'portrait-primary',
        start_url: '/?pwa=1',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
    }),
  ],
});
