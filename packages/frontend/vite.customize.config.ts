import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// The Customize app is its own page, built apart from the configure page into
// dist-customize/. The server serves it at /customize only when CUSTOMIZE_ENABLED
// is true, so the public instance never exposes it.
export default defineConfig({
  root: 'customize',
  base: '/customize/',
  publicDir: false,
  plugins: [vue()],
  server: {
    port: 5174,
    proxy: {
      '/customize/api': 'http://localhost:7000',
      '/health': 'http://localhost:7000',
    },
  },
  build: {
    outDir: '../dist-customize',
    emptyOutDir: true,
  },
})
