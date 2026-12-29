import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
export default defineConfig({
  root: 'apps/web',
  envDir: '../..',
  build: { outDir: '../../dist', emptyOutDir: true },
  worker: { format: 'es' },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'GaliSanket',
        short_name: 'GaliSanket',
        start_url: '/demo',
        display: 'standalone',
        theme_color: '#12343a',
        icons: [{ src: '/mark.svg', sizes: 'any', type: 'image/svg+xml' }],
      },
      workbox: {
        globPatterns: ['**/*.{css,html,js,svg,woff2}', 'results.json'],
        globIgnores: ['models/**', '**/cv.worker*', '**/ort-*'],
        navigateFallbackDenylist: [/^\/api\//, /^\/models\//],
      },
    }),
  ],
})
