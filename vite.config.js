import { defineConfig } from 'vite';

// Relative base so the built site works from any sub-path (GitHub Pages, static hosts, file servers).
export default defineConfig({
  base: './',
  build: { target: 'es2020', chunkSizeWarningLimit: 1500 },
});
