import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': { target: process.env.API_URL ?? 'http://127.0.0.1:8000', changeOrigin: true },
    },
  },
  worker: { format: 'es' },
  // The map library is large and loads in its own chunk, after the form is usable.
  build: { chunkSizeWarningLimit: 1200 },
})
