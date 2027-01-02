// Looks into the built files themselves: the page with the address of the test server, and the page as it is shipped today.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { expect, test } from '@playwright/test';

const repo = join(import.meta.dirname, '../../..');
const web = join(repo, 'apps/web');

for (const dist of ['dist-e2e', 'dist-e2e-off']) {
  const files = readdirSync(join(web, dist), { recursive: true, encoding: 'utf8' }).filter((f) => /\.(js|css|html|map|json|txt)$/.test(f));
  const read = (name: string) => readFileSync(join(web, dist, name), 'utf8');
  const html = read('index.html');
  const first = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.(js|css))"/g)].map((m) => m[1]!);

  test(`the page holds no recording and nothing of the tests: ${dist}`, () => {
    const cellsOf = (name: string) => [name, /"cells": ?"([^"]{120})/.exec(readFileSync(join(repo, name), 'utf8'))![1]!] as const;
    const recordings = [cellsOf('apps/web/src/draft-assets/sample-run.json'), cellsOf('packages/contract/recorded/flows/sccv-add-customer.json')];
    const marks = ['5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01', 'question-correct', 'sample-run', 'only-for-this-test', 'draft-assets', ...recordings.map(([, cells]) => cells)];
    // The marks are really in the recordings and in the test server, so finding none of them means something.
    const source = ['apps/web/src/draft-assets/sample-run.json', 'packages/contract/recorded/flows/sccv-add-customer.json', 'apps/web/src/draft.tsx', 'apps/web/src/draft-assets/recorded.ts', 'tests/e2e/server/main.ts'].map((f) => readFileSync(join(repo, f), 'utf8')).join('') + 'sample-run';
    for (const mark of marks) expect(source.includes(mark), mark).toBe(true);
    expect(files.length).toBeGreaterThan(20);
    for (const file of files) for (const mark of marks) expect(read(file).includes(mark), `${file}: ${mark.slice(0, 30)}`).toBe(false);
  });

  test(`the first files are small, and the room and the practice copy are not in them: ${dist}`, () => {
    const size = (names: string[]) => names.reduce((sum, name) => sum + gzipSync(read(name)).length, 0);
    const scripts = first.filter((f) => f.endsWith('.js'));
    expect(first.length).toBeGreaterThan(1);
    expect(size(scripts)).toBeLessThan(90 * 1024);
    // The React in them is the smaller one: apps/web/less-react.ts. This sentence stands in the whole one only, and the other one in both.
    const react = readFileSync(join(web, 'node_modules/react-dom/cjs/react-dom-client.production.js'), 'utf8');
    for (const [words, there] of [['View transition was skipped because document visibility state is hidden.', false], ['https://react.dev/errors/', true]] as const) {
      expect(react).toContain(words);
      expect(scripts.some((f) => read(f).includes(words)), words).toBe(there);
    }
    expect(size(first.filter((f) => f.endsWith('.css')))).toBeLessThan(15 * 1024);
    // Each of these is somewhere in the build, but in no first file.
    const later = files.filter((f) => f.endsWith('.js') && !first.includes(f));
    for (const mark of ['WebGLRenderer', 'backroom-live', 'WebAssembly', 'AudioContext', 'Vorl\u00e4ufige']) {
      expect(later.some((f) => read(f).includes(mark)), mark).toBe(true);
      for (const file of scripts) expect(read(file).includes(mark), mark).toBe(false);
    }
  });

  test(`the licence of every package in the page is in notices.txt, and no first file has it: ${dist}`, () => {
    const notices = read('notices.txt');
    const names = new Set(files.filter((f) => f.endsWith('.map')).flatMap((f) => (JSON.parse(read(f)) as { sources: string[] }).sources).flatMap((s) => /.*\/node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(s)?.[1] ?? []));
    expect(names.size).toBeGreaterThan(10);
    for (const name of [...names, '@fontsource-variable/instrument-sans', '@fontsource/jersey-20']) expect(notices, name).toMatch(new RegExp(`^${name} \\d+\\.\\d+\\.\\d+$`, 'm'));
    for (const words of ['Copyright (c) Meta Platforms, Inc. and affiliates.', 'DOSBox', 'SCCV', 'Spleen', 'Fluxo de Caixa', 'DH Cash Register', 'wasm-bindgen 0.', 'The Rust standard library', 'GNU GENERAL PUBLIC LICENSE', 'SIL OPEN FONT LICENSE']) expect(notices, words).toContain(words);
    expect(notices).not.toContain(process.env.HOME!);
    expect(read('proof/index.html')).toContain('href="/notices.txt"');
    for (const f of first) expect(read(f)).not.toContain('Copyright (c) Meta Platforms');
  });

  test(`the maps of the code name no folder and no person of ours: ${dist}`, () => {
    const maps = files.filter((f) => f.endsWith('.map'));
    expect(maps.length).toBeGreaterThan(20);
    const outside = (path: string) => /^(\/|[a-z]:|file:)/i.test(path);
    // The rule does see such a path, so finding none means something.
    expect(outside(join(web, 'src/main.tsx'))).toBe(true);
    const home = process.env.HOME!;
    expect(home.length).toBeGreaterThan(3);
    for (const file of files) expect(read(file).includes(home), file).toBe(false);
    for (const file of maps) {
      const { sources, sourceRoot } = JSON.parse(read(file)) as { sources: string[]; sourceRoot?: string };
      expect([sourceRoot ?? '', sources.filter(outside)], file).toEqual(['', []]);
    }
  });

  test(`the rules of the page let no text become code: ${dist}`, () => {
    for (const page of ['index.html', 'proof/index.html', 'join/index.html', '404.html']) {
      const rules = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(read(page))![1]!;
      expect(rules).toContain("'wasm-unsafe-eval'");
      expect(rules).not.toContain("'unsafe-eval'");
      expect(/script-src [^;]*/.exec(rules)![0]).not.toMatch(/unsafe-inline|https:|\*/);
    }
  });
}
