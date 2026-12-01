import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png'],
      manifest: {
        name: 'B\u2009R\u2009E\u2009A\u2009T\u2009H\u2009E',          // غيّري: الاسم الكامل
        short_name: 'B\u200AR\u200AE\u200AA\u200AT\u200AH\u200AE',            // غيّري: الاسم تحت الأيكون
        description: 'A creative digital yearly journal.',
        theme_color: '#fde3e8',           // غيّري: لون التطبيق
        background_color: '#fde3e8',      // غيّري: لون شاشة البداية
        display: 'standalone',
        start_url: '/',
        scope: '/',
        lang: 'en',                       // غيّري لو عربي: 'ar'
        dir: 'ltr',                       // غيّري لو عربي: 'rtl'
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'pwa-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        importScripts: ['push-sw.js'],
        // عشان three.js بيكبّر الملفات
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'google-fonts-css' },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-files',
              expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
});