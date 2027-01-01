import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { firstRoom } from './first-room.ts';
import { withLearn } from './src/learn/build.ts';
import { servers, withPolicy } from './policy.ts';
import { withProof } from './src/proof/build.ts';
import { withSidePages } from './src/side/build.ts';

const commit = process.env.COMMIT_ID ?? 'local';
const pagesBase = '/1994-is-typing/';
let base = '/';
let live: ReturnType<typeof servers>;

export default withLearn(withSidePages(withProof(defineConfig({
  plugins: [
    react(),
    {
      name: 'pages',
      config(_, { mode }) {
        if (mode === 'pages') return {
          base: pagesBase,
          // Keep even an inherited VITE_BACKEND_URL or local .env out of the bundle and policy.
          envPrefix: [],
          build: { outDir: 'dist-pages' + pagesBase },
        };
      },
      configResolved(config) { base = config.base; },
    },
    { name: 'commit', transformIndexHtml: (html) => html.replace('%COMMIT%', commit).replace('%ROOM%', firstRoom(base)) },
    // The development server runs code of its own in the page, so only the built page has the policy.
    {
      name: 'policy', apply: 'build',
      // Vite has now read the same mode and environment files as import.meta.env in session.ts.
      configResolved(config) { live = servers(config.env, config.build.outDir); },
      transformIndexHtml: { order: 'post', handler(html, context) {
        // Vite handles assets, but leaves links and frames in the pre-rendered pages alone.
        if (base !== '/') html = html.replace(/(<(?:a|iframe) [^>]*?(?:href|src)=")\/(?!\/)/g, '$1' + base);
        return withPolicy(html, context.path, live);
      } },
    },
  ],
  define: { __COMMIT__: JSON.stringify(commit) },
  // Without the preload helper for very old browsers: they load the same files, only a little later.
  build: { target: 'es2022', sourcemap: true, assetsInlineLimit: 0, modulePreload: { polyfill: false } },
  test: { environment: 'jsdom', setupFiles: ['./test/setup.ts'], restoreMocks: true },
}))));
