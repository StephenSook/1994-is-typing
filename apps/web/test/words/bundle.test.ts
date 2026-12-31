// @vitest-environment node
import { expect, it } from 'vitest';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';
import { languages } from '../../src/words/catalog';

// Keep this independent of when the phone lane starts importing the catalog.
it('only English ships with the first words bundle', async () => {
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    build: {
      target: 'es2022',
      write: false,
      rollupOptions: {
        input: resolve(import.meta.dirname, '../../src/words/index.ts'),
        preserveEntrySignatures: 'strict',
      },
    },
  });
  if (Array.isArray(result) || !('output' in result)) throw Error('Expected one build');
  const chunks = result.output.filter(item => item.type === 'chunk');
  const entry = chunks.find(chunk => chunk.isEntry);
  expect(entry).toBeDefined();
  const first = new Set([entry!.fileName]);
  for (const file of first) {
    const chunk = chunks.find(item => item.fileName === file);
    for (const dependency of chunk!.imports) first.add(dependency);
  }
  const initial = chunks.filter(chunk => first.has(chunk.fileName));
  const sources = initial.flatMap(chunk => Object.keys(chunk.modules));
  expect(sources.some(path => path.endsWith('/words/en.ts'))).toBe(true);
  expect(sources.filter(path => path.includes('/words/locales/'))).toEqual([]);
  const lazy = chunks.filter(chunk => chunk.isDynamicEntry);
  for (const lang of languages.slice(1)) {
    const chunk = lazy.find(item => item.facadeModuleId?.endsWith('/locales/' + lang + '.ts'));
    expect(chunk, lang).toBeDefined();
    expect(Object.keys(chunk!.modules).filter(id => id.includes('/words/locales/'))).toHaveLength(1);
  }
  const bytes = initial.reduce((sum, chunk) => sum + gzipSync(chunk.code).length, 0);
  expect(bytes).toBeGreaterThan(0);
  process.stdout.write(`Words entry: ${bytes} gzip bytes, ${lazy.length} lazy chunks\n`);
});
