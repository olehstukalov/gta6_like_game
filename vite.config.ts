import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

// Served over HTTPS (self-signed) on all interfaces so the game is reachable
// from the internal network, e.g. https://192.168.18.104:5173
export default defineConfig(({ command }) => ({
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    https: command === 'serve' ? {
      key: readFileSync(new URL('./.vite/luke-https/server.key', import.meta.url)),
      cert: readFileSync(new URL('./.vite/luke-https/server.pem', import.meta.url)),
    } : undefined,
  },
  preview: { host: '0.0.0.0', port: 4173 },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
}))
