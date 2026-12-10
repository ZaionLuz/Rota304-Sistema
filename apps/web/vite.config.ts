import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['logo.jpg', 'favicon.png'],
      manifest: {
        name: 'Rota 304 — Mesas e Comandas', short_name: 'Rota 304', lang: 'pt-BR',
        description: 'Sistema de mesas e comandas do restaurante Rota 304',
        theme_color: '#2B1B10', background_color: '#2B1B10', display: 'standalone', start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
      workbox: {
        navigateFallbackDenylist: [/^\/api/, /^\/socket\.io/],
        runtimeCaching: [
          { urlPattern: ({ url }) => url.pathname.startsWith('/api/menu') || url.pathname.startsWith('/api/tables'), handler: 'NetworkFirst', options: { cacheName: 'api-leitura', networkTimeoutSeconds: 4 } },
          { urlPattern: /fonts\.(googleapis|gstatic)\.com/, handler: 'CacheFirst', options: { cacheName: 'fontes' } },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  server: {
    host: true, port: 5173,
    proxy: { '/api': 'http://localhost:3304', '/uploads': 'http://localhost:3304', '/socket.io': { target: 'http://localhost:3304', ws: true } },
  },
});
