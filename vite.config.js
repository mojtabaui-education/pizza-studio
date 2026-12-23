import { defineConfig } from 'vite';

// Relative base: the build works from any sub-path (GitHub Pages project sites).
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  server: { port: 5190, strictPort: true },
});
