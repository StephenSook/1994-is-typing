import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { firstRoom } from './first-room.ts';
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
  // Preload every first script. Let native imports discover the dependencies of later scripts.
  build: { target: 'es2022', sourcemap: true, assetsInlineLimit: 0, modulePreload: { polyfill: false, resolveDependencies: (_, files, context) => context.hostType === 'html' ? files : [] } },
  test: { environment: 'jsdom', setupFiles: ['./test/setup.ts'], restoreMocks: true },
})))));
