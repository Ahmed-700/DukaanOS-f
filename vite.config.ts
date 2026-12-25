import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // Short commit id on Vercel builds, so crash reports say which version they came from.
  define: { 'import.meta.env.VITE_APP_VERSION': JSON.stringify(process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'dev') },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // Custom SW: we need push, notificationclick and the POST share-target handler.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'prompt',
      injectRegister: false,
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,wav,woff2}'],
        // The Urdu font (~300 KB) is cached by the service worker only for people who pick Urdu.
        globIgnores: ['**/noto-nastaliq-*'],
      },
      devOptions: { enabled: true, type: 'module', navigateFallback: 'index.html' },
      manifest: {
        id: '/',
        name: 'DukaanOS',
        short_name: 'DukaanOS',
        description: 'Counter billing, khata, stock and 60-second day close for local shops.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#F8FAFC',
        theme_color: '#4F46E5',
        categories: ['business', 'finance', 'productivity'],
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          {
            name: 'New Sale',
            short_name: 'Sale',
            url: '/sale?focus=cart',
            icons: [{ src: '/icons/shortcut-sale.png', sizes: '96x96', type: 'image/png' }],
          },
          {
            name: 'Khata',
            short_name: 'Khata',
            url: '/khata',
            icons: [{ src: '/icons/shortcut-khata.png', sizes: '96x96', type: 'image/png' }],
          },
          {
            name: 'Close Day',
            short_name: 'Close',
            url: '/more/close-day',
            icons: [{ src: '/icons/shortcut-close.png', sizes: '96x96', type: 'image/png' }],
          },
        ],
        // Inbound: share a banking screenshot straight into DukaanOS (Android/desktop installs).
        share_target: {
          action: '/share-target',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            title: 'title',
            text: 'text',
            files: [{ name: 'media', accept: ['image/jpeg', 'image/png', 'image/webp', 'image/*'] }],
          },
        },
      },
    }),
  ],
  server: {
    port: 5173,
    // VITE_API_PROXY lets a second local stack run side by side (defaults to the normal API port).
    proxy: { '/api': { target: process.env.VITE_API_PROXY ?? 'http://localhost:8787', changeOrigin: true } },
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    rolldownOptions: {
      output: {
        // Long-lived vendor chunks: app deploys don't bust the cached framework code.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler|react-router)[\\/]/ },
            { name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/ },
            // Only loaded when someone opens the scanner / imports a file.
            { name: 'scanner', test: /node_modules[\\/](barcode-detector|zxing-wasm)[\\/]/ },
            { name: 'excel', test: /node_modules[\\/](read-excel-file|fflate|saxen|unzipper-esm|worker-f)[\\/]/ },
            { name: 'vendor', test: /node_modules[\\/]/ },
          ],
        },
      },
    },
  },
});
