import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    // Hoisted UI dependencies must use the same React dispatcher as this app.
    dedupe: ['react', 'react-dom'],
    alias: {
      "@": fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5175,
    fs: { allow: [fileURLToPath(new URL('./', import.meta.url)), fileURLToPath(new URL('../../packages/ui/', import.meta.url))] },
  }
})
