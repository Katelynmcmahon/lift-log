import { defineConfig } from 'vitest/config';
import { loadEnv } from 'vite';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath } from 'node:url';

// Content-Security-Policy for production builds only (the dev server injects inline scripts).
const csp: Plugin = {
  name: 'lift-log-csp',
  apply: 'build',
  transformIndexHtml: () => [{
    tag: 'meta', injectTo: 'head-prepend',
    attrs: {
      'http-equiv': 'Content-Security-Policy',
      content: [
        "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:", "manifest-src 'self'", "worker-src 'self'",
        "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://*.firebaseapp.com",
        "object-src 'none'", "base-uri 'self'", "form-action 'none'", "frame-src 'none'"
      ].join('; ')
    }
  }]
};

export default defineConfig(({ mode }) => {
  const preview = loadEnv(mode, process.cwd(), 'VITE_').VITE_CHANNEL === 'preview';
  return {
  base: './',
  plugins: [
    react(),
    csp,
    VitePWA({
      registerType: 'prompt',          // the app reloads into a new version only when you're idle
      injectRegister: false,
      includeAssets: ['icon-192.png', 'icon-512.png', 'apple-touch-icon.png'],
      manifest: {
        name: preview ? 'Lift Log (preview)' : 'Lift Log',
        short_name: preview ? 'Lift Log Pre' : 'Lift Log',
        description: 'Workout tracker that works offline',
        start_url: './', scope: './', display: 'standalone', orientation: 'portrait',
        background_color: '#111827', theme_color: '#111827',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,webmanifest}'],
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        importScripts: ['migrate-sw.js']
      }
    })
  ],
  test: {
    environment: 'jsdom',
    globals: true,
    env: { VITE_SYNC: 'off' },
    setupFiles: ['src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    alias: { 'virtual:pwa-register/react': fileURLToPath(new URL('./src/test/pwa-stub.ts', import.meta.url)) }
  }
  };
});
