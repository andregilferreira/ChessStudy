import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { visualizer } from 'rollup-plugin-visualizer';

export default defineConfig(({ mode }) => ({
  // GitHub Pages serves the app from /ChessStudy/; the deploy workflow sets BASE_PATH.
  base: process.env.BASE_PATH ?? '/',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Chess Study',
        short_name: 'Chess Study',
        description: 'Structured chess training by rating level',
        theme_color: '#1b1d22',
        background_color: '#1b1d22',
        display: 'standalone',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' }],
      },
      workbox: {
        // Puzzle shards and engine files are cached at runtime, not precached.
        globPatterns: ['**/*.{js,css,html,svg}'],
        globIgnores: ['**/puzzles/**', '**/engine/**'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.includes('/puzzles/'),
            handler: 'CacheFirst',
            options: { cacheName: 'puzzle-shards' },
          },
        ],
      },
    }),
    mode === 'analyze' && visualizer({ filename: 'stats.html', gzipSize: true }),
  ],
}));
