// Vite Config
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'

const localLandingMedia = fileURLToPath(new URL('./src/pages/auth/landingMedia.js', import.meta.url))
const emptyLandingMedia = fileURLToPath(new URL('./src/pages/auth/landingMedia.empty.js', import.meta.url))

export default defineConfig(({ command, mode }) => {
  // Local reference footage is for design review only. Dev and the local-review
  // preview load it; production builds resolve the empty module instead.
  const useLocalLandingMedia = command === 'serve' || mode === 'local-review'

  return {
    plugins: [react()],
    resolve: {
      alias: {
        '@landing-media': useLocalLandingMedia ? localLandingMedia : emptyLandingMedia,
      },
    },
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: 'http://localhost:8000',
          ws: true,
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api/, ''),
        },
      },
    },
    build: {
      chunkSizeWarningLimit: 800,
      rollupOptions: {
        output: {
          manualChunks: {
            vendor: ['react', 'react-dom', 'react-router-dom'],
            ui: ['lucide-react', 'react-i18next', 'i18next'],
            supabase: ['@supabase/supabase-js'],
            map: ['leaflet', 'react-leaflet'],
          },
        },
      },
    },
  }
})
