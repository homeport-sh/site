import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { rscKit } from '@rsc-kit/core/vite'
import { nitro } from 'nitro/vite'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  plugins: [
    nitro({ preset: "bun", serveStatic: 'inline' }),
    rscKit({
      sourceDir: 'src',
      contentSecurityPolicy: {
        extend: {
          // images by address, and uploads sent straight to the bucket
          'img-src': 'data: blob: https:',
          // the editor (Puck) adds <style> tags as blocks are dragged
          'style-src': "'unsafe-inline'",
          'connect-src': 'https://*.r2.cloudflarestorage.com',
        },
      },
    }),
    react({ compiler: true }),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
})
