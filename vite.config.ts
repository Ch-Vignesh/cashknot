import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

// GitHub Pages serves the site from /<repo-name>/. The deploy workflow sets
// BASE_PATH to that subpath; local dev and preview use the root.
const base = process.env.BASE_PATH ?? '/';

// https://vite.dev/config/
export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      // Milestone 8 revisits this (update prompt, install prompt, icons).
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'CashKnot',
        short_name: 'CashKnot',
        description:
          'CashKnot: a free, open-source expense tracker for rupees across your banks, cards, wallets and UPI apps.',
        lang: 'en-IN',
        theme_color: '#3D2BE8',
        background_color: '#F3F4FA',
        display: 'standalone',
        start_url: '.',
        scope: '.',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'widget/**/*.test.ts'],
    // Run tests in India Standard Time so date bugs near midnight show up
    // even on CI machines that run in UTC.
    env: { TZ: 'Asia/Kolkata' },
  },
});
