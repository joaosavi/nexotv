import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// The curation editor is its own page, built apart from the configure page into
// dist-editor/. The server serves it only when CURATION_DIR and
// CURATION_EDITOR_PASSWORD are set, so the public instance never exposes it.
export default defineConfig({
  root: 'editor',
  base: '/curation/editor/',
  plugins: [vue()],
  server: {
    port: 5174,
    proxy: { '/curation': 'http://localhost:7000' },
  },
  build: {
    outDir: '../dist-editor',
    emptyOutDir: true,
  },
})
