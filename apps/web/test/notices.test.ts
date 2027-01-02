// The built page hands on the licence of everything in it that other people made, and a package without one stops the build.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { builtFrom, crates, folderWorks, noticesText, packagesOf, packageWork, rustWorks } from '../notices';

const made: string[] = [];
function folder(files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), 'notices-'));
  made.push(dir);
  for (const [name, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, name)), { recursive: true }); writeFileSync(join(dir, name), text); }
  return dir;
}
afterEach(() => { for (const dir of made.splice(0)) rmSync(dir, { recursive: true }); });
const named = '{"name":"a","version":"1.2.3"}';

it('a package without a licence stops the build, and a notice alone is none', () => {
  expect(() => packageWork(folder({ 'package.json': named, 'README.md': 'MIT' }))).toThrow('a 1.2.3 is in the built page and has no licence');
  expect(() => packageWork(folder({ 'package.json': named, NOTICE: 'by A' }))).toThrow('no licence');
  const { name, text } = packageWork(folder({ 'package.json': named, LICENSE: 'You may.', NOTICE: 'By A.' }));
  expect(name).toBe('a 1.2.3');
  for (const words of ['You may.', 'By A.']) expect(text).toContain(words);
});

it('the packages come out of the maps of the built files, the ones of a worker and a copied font too', () => {
  const dir = folder({
    'assets/main.js': '', 'assets/main.js.map': JSON.stringify({ sources: ['../node_modules/.pnpm/b@1/node_modules/@x/b/dist/b.js', '../src/main.tsx'] }),
    'assets/some.worker.js': '', 'assets/some.worker.js.map': JSON.stringify({ sources: ['../node_modules/c/c.js?v=1', '\u0000../node_modules/c/d.js'] }),
  });
  const names = [...packagesOf(builtFrom(dir, new Map([['assets/z.woff2', ['/y/node_modules/@font/z/files/z.woff2']]])))].map((p) => p.split('/node_modules/').at(-1));
  expect(names.sort()).toEqual(['@font/z', '@x/b', 'c']);
});

it('a script without a map stops the build, because nobody knows what is in it', () => {
  expect(() => builtFrom(folder({ 'assets/main.js': '' }))).toThrow('main.js');
  expect(() => builtFrom(folder({ 'index.html': '' }))).toThrow('any of them');
  // One that was copied as it is has no map, and its folder is known.
  const dir = folder({ 'assets/main.js': '', 'assets/main.js.map': '{"sources":[]}', 'assets/old.js': '' });
  expect(() => builtFrom(dir, new Map([['assets/old.js', []]]))).toThrow('old.js');
  expect(builtFrom(dir, new Map([['assets/old.js', ['/y/old.js']]]))).toEqual(['/y/old.js']);
});

it('a licence in our own folders that nobody wrote down stops the build, and so does one that went away', () => {
  const known = { 'src/theirs/LICENSE.txt': { name: 'Theirs', source: 'https://example.org' } };
  const files = { 'src/theirs/LICENSE.txt': 'You may.', 'src/own.ts': '', 'public/own.txt': '' };
  expect(folderWorks(folder(files), known)).toEqual([{ name: 'Theirs (https://example.org)', text: 'You may.' }]);
  expect(() => folderWorks(folder({ ...files, 'public/fonts/NEW-LICENSE.txt': '' }), known)).toThrow('NEW-LICENSE.txt');
  expect(() => folderWorks(folder({ 'src/own.ts': '', 'public/own.txt': '' }), known)).toThrow('other licences');
  expect(folderWorks().length).toBeGreaterThan(5);
});

it('the list of the Rust packages is the one of Cargo.lock, each with its text', () => {
  expect(rustWorks().length).toBeGreaterThan(20);
  expect(crates().some((c) => c.startsWith('wasm-bindgen 0.'))).toBe(true);
  const text = readFileSync(join(import.meta.dirname, '../licences/rust.txt'), 'utf8');
  for (const wrong of [[...crates(), 'new 1.0.0'], crates().slice(1)]) expect(() => rustWorks(text, wrong.sort())).toThrow('Cargo.lock');
  expect(() => rustWorks(text.replace(/^(==== serde 1[^\n]*\n)[^]*?(?=^==== )/m, '$1'))).toThrow('Cargo.lock');
});

it('one text stands once, with all the names that it is for', () => {
  const text = noticesText([{ name: 'b 1', text: 'You may. \n' }, { name: 'a 1', text: 'You may.' }, { name: 'c 1', text: 'You may too.' }, { name: 'a 1', text: 'You may.' }]);
  expect(text.match(/You may\.$/gm)).toHaveLength(1);
  expect(text).toContain('\na 1\nb 1\n');
  expect(text).toContain('\nc 1\n');
});
