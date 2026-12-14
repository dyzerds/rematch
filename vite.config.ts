import { defineConfig } from 'vite';

// base './' keeps every asset path relative, so the build works under any
// GitHub Pages sub-path (https://<user>.github.io/<repo>/) without config.
export default defineConfig({
  base: './',
  worker: { format: 'es' },
  build: { target: 'es2023', outDir: 'dist' },
});
