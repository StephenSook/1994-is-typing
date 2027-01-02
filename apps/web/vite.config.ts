import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { firstRoom } from './first-room.ts';
import { withLessReact } from './less-react.ts';
import { withNotices } from './notices.ts';
import { withLearn } from './src/learn/build.ts';
import { servers, withPolicy } from './policy.ts';
import { withProof } from './src/proof/build.ts';
import { withSetup } from './src/setup/build.ts';
import { withSidePages } from './src/side/build.ts';
import { splitWords } from './src/words/split.ts';

const commit = process.env.COMMIT_ID ?? 'local';
let live: ReturnType<typeof servers>;

export default withSetup(withLearn(withSidePages(withProof(defineConfig({
  plugins: [
    react(),
    splitWords(),
    withLessReact(),
    withNotices(),
    { name: 'commit', transformIndexHtml: (html) => html.replace('%COMMIT%', commit).replace('%ROOM%', firstRoom()) },
    // The development server runs code of its own in the page, so only the built page has the policy.
    {
      name: 'policy', apply: 'build',
      // Vite has now read the same mode and environment files as import.meta.env in session.ts.
      configResolved(config) { live = servers(config.env, config.build.outDir); },
      transformIndexHtml: { order: 'post', handler: (html, context) => withPolicy(html, context.path, live) },
    },
  ],
  define: { __COMMIT__: JSON.stringify(commit) },
  // Without the preload helper for very old browsers: they load the same files, only a little later.
  build: { target: 'es2022', sourcemap: true, assetsInlineLimit: 0, modulePreload: { polyfill: false } },
  test: { environment: 'jsdom', setupFiles: ['./test/setup.ts'], restoreMocks: true },
})))));
