import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { firstRoom } from './first-room.ts';

const commit = process.env.COMMIT_ID ?? 'local';

export default defineConfig({
  plugins: [react(), { name: 'commit', transformIndexHtml: (html) => html.replace('%COMMIT%', commit).replace('%ROOM%', firstRoom()) }],
  define: { __COMMIT__: JSON.stringify(commit) },
  build: { target: 'es2022', sourcemap: true, assetsInlineLimit: 0 },
  test: { environment: 'jsdom', setupFiles: ['./test/setup.ts'], restoreMocks: true },
});
