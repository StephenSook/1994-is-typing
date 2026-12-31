import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  define: { __COMMIT__: JSON.stringify(process.env.COMMIT_ID ?? 'local') },
  build: { target: 'es2022', sourcemap: true, assetsInlineLimit: 0 },
  test: { environment: 'jsdom', setupFiles: ['./test/setup.ts'], restoreMocks: true },
});
