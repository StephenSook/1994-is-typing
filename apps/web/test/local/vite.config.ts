// The test page of the practice copy, as its own small build. The product build never knows about it.
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  root: new URL('./site', import.meta.url).pathname,
  base: './',
  publicDir: new URL('../../public', import.meta.url).pathname,
  plugins: [react()],
  build: { target: 'es2022', outDir: process.env.PRACTICE_SITE, emptyOutDir: true, assetsInlineLimit: 0 },
});
