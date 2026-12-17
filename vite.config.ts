import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { legacyPrototypeLinks } from './scripts/legacy-prototype-links'
import { devCompression } from './scripts/dev-compression'
import { prototypeCache } from './scripts/prototype-cache'

export default defineConfig({
  plugins: [devCompression(), react(), legacyPrototypeLinks(), prototypeCache()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api/v1': { target: 'http://127.0.0.1:18741', changeOrigin: true },
      '/integration': { target: 'http://127.0.0.1:18741', changeOrigin: true },
    },
  },
})
