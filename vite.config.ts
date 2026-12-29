import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
export default defineConfig({
  root: 'apps/web',
  envDir: '../..',
  build: {
    outDir: '../../dist',
    emptyOutDir: true,
    modulePreload: false,
    rollupOptions: {
      output: {
        // Keep the first visit from depending on a single large script download.
        manualChunks(id) {
          if (
            id.includes('/node_modules/react-dom/') ||
            id.includes('/node_modules/react/') ||
            id.includes('/node_modules/scheduler/')
          )
            return 'react'
          if (id.includes('/node_modules/dexie/')) return 'storage'
          if (id.includes('/node_modules/zod/')) return 'validation'
        },
      },
    },
  },
  worker: { format: 'es' },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      manifest: {
        name: 'GaliSanket',
        short_name: 'GaliSanket',
        start_url: '/demo',
        display: 'standalone',
        theme_color: '#12343a',
        icons: [{ src: '/mark.svg', sizes: 'any', type: 'image/svg+xml' }],
      },
      workbox: {
        inlineWorkboxRuntime: true,
        skipWaiting: true,
        clientsClaim: true,
        globPatterns: ['**/*.{css,html,js,svg,woff2}', 'results.json'],
        globIgnores: ['models/**', '**/cv.worker*', '**/ort-*'],
        navigateFallbackDenylist: [/^\/api\//, /^\/models\//],
      },
    }),
  ],
})
