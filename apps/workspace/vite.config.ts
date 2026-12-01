import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'

// https://vite.dev/config/
export default defineConfig({
  // Local launcher supplies a public-only environment; never mix in hosted env files.
  envDir: process.env.MESS_LOCAL_APP === 'true' ? false : undefined,
  // Use the same platform marker as the API; do not maintain a second upload-size setting.
  define: { 'import.meta.env.VITE_HOST_VERCEL': JSON.stringify(process.env.VERCEL ? '1' : '') },
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': '/src',
    },
  },
  server: {
    fs: { allow: [fileURLToPath(new URL('./', import.meta.url)), fileURLToPath(new URL('../../packages/', import.meta.url))] },
  },
})
