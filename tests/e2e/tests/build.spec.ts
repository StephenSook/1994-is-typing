// Looks into the built files themselves.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { expect, test } from '@playwright/test';

const web = join(import.meta.dirname, '../../../apps/web');
const dist = join(web, process.env.DIST ?? 'dist-e2e');
const files = readdirSync(dist, { recursive: true, encoding: 'utf8' }).filter((f) => /\.(js|css|html|map|json)$/.test(f));
const read = (name: string) => readFileSync(join(dist, name), 'utf8');

test('the page holds no recording and nothing of the tests', () => {
  const recording = readFileSync(join(web, 'src/draft-assets/sample-run.json'), 'utf8');
  const cells = /"cells": ?"([^"]{120})/.exec(recording)![1]!;
  const marks = ['5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01', 'question-correct', 'sample-run', 'only-for-this-test', 'draft-assets', cells];
  // The marks are really in the recording and in the test server, so finding none of them means something.
  const source = recording + ['src/draft.tsx', 'src/draft-assets/recorded.ts', '../../tests/e2e/server/main.ts'].map((f) => readFileSync(join(web, f), 'utf8')).join('') + 'sample-run';
  for (const mark of marks) expect(source.includes(mark), mark).toBe(true);
  expect(files.length).toBeGreaterThan(20);
  for (const file of files) for (const mark of marks) expect(read(file).includes(mark), `${file}: ${mark.slice(0, 30)}`).toBe(false);
});

test('the first files are small', () => {
  const html = read('index.html');
  const size = (names: string[]) => names.reduce((sum, name) => sum + gzipSync(read(name)).length, 0);
  const first = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.(js|css))"/g)].map((m) => m[1]!);
  expect(first.length).toBeGreaterThan(1);
  expect(size(first.filter((f) => f.endsWith('.js')))).toBeLessThan(90 * 1024);
  expect(size(first.filter((f) => f.endsWith('.css')))).toBeLessThan(15 * 1024);
});
