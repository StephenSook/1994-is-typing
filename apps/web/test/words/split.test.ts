// @vitest-environment node
// The first scripts bring only the English words that they can show. Nothing may ask for a word that is not there yet.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'vite';
import { expect, it } from 'vitest';
import { en, type Key } from '../../src/words/en';
import { firstWords, later, REST, splitWords, together } from '../../src/words/split';

const src = join(import.meta.dirname, '../../src');
const first = firstWords();
const asked = (path: string) => [...readFileSync(path, 'utf8').matchAll(/\bt\('(\w+)'/g)].map(([, key]) => key as Key).filter((key) => Object.hasOwn(en, key));

it('the first scripts have every word of the form, and not the words of the desk', () => {
  const scripts = together(join(src, 'main.tsx'));
  expect(scripts.size).toBeGreaterThan(35);
  for (const name of ['app/App.tsx', 'phone/view/PhoneView.tsx', 'phone/view/InputRow.tsx', 'phone/view/Note.tsx', 'words/phone.ts']) expect(scripts).toContain(join(src, name));
  for (const name of ['words/rest.ts', 'phone/view/Answer.tsx', 'desk/Desk.tsx', 'app/line.ts']) expect(scripts).not.toContain(join(src, name));
  for (const key of ['buttonSave', 'fieldName', 'waiting_on_phone', 'undone', 'mask', 'didNotWork', 'machine_starting'] as const) expect(first).toContain(key);
  for (const key of ['trashFile', 'undoAsk', 'joinGone', 'partTypes'] as const) expect(first).not.toContain(key);
  expect(first.size).toBeLessThan(Object.keys(en).length / 2);
});

it('every part that loads later brings the other words before it shows one', () => {
  const seen = new Set([join(src, 'main.tsx'), join(src, 'join/main.tsx'), join(src, 'side/lost-page.tsx')]);
  const without: string[] = [];
  let words = 0;
  // `has`: what was loaded before it had them already.
  const walk = (root: string, has: boolean) => {
    const files = together(root);
    const brings = has || files.has(REST);
    for (const path of files) for (const key of asked(path)) { words++; if (!brings && !first.has(key)) without.push(`${path.slice(src.length)}: ${key}`); }
    for (const next of later(files)) if (!seen.has(next)) { seen.add(next); walk(next, brings); }
  };
  for (const root of [...seen]) walk(root, false);
  expect(without).toEqual([]);
  // The walk really went through the page.
  expect(words).toBeGreaterThan(200);
  expect(seen).toContain(join(src, 'app/WithDesk.tsx'));
});

it('the two parts of the built list are the whole list', async () => {
  const result = await build({
    configFile: false, logLevel: 'silent', plugins: [splitWords()],
    build: { target: 'es2022', write: false, minify: false, lib: { entry: { all: join(src, 'words/rest.ts'), en: join(src, 'words/en.ts') }, formats: ['es'] } },
  });
  const [one] = Array.isArray(result) ? result : [result];
  if (!('output' in one!)) throw Error('Expected one build');
  const code = one.output.map((c) => ('code' in c ? c.code : '')).join('\n');
  for (const [key, value] of Object.entries(en)) expect(code, key).toContain(JSON.stringify(typeof value === 'string' ? value : value.other));
});
