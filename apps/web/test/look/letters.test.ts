import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GLYPHS, LETTERS, letterTable, missingLetters, TABLE_NAMES } from '../../src/look/crt/letters.ts';
import { readAtlas } from '../../src/look/crt/atlas.ts';
import { atlasFile, fontRows, REPO } from './spleen-files.ts';

/** The tables of the Rust side, from its own source. */
function rustTables(): Map<string, (string | null)[]> {
  const src = readFileSync(join(REPO, 'crates/text/src/tables.rs'), 'utf8');
  const out = new Map<string, (string | null)[]>();
  for (const m of src.matchAll(/\("([a-z0-9-]+)", \[([\s\S]*?)\]\)/g)) {
    out.set(m[1]!, [...m[2]!.matchAll(/Some\('\\u\{([0-9a-f]+)\}'\)|None/g)].map((x) => (x[1] ? String.fromCodePoint(parseInt(x[1], 16)) : null)));
  }
  return out;
}

describe('letter tables', () => {
  const rust = rustTables();

  it('holds the same 24 tables as the Rust side, letter for letter', () => {
    expect(rust.size).toBe(24);
    expect([...TABLE_NAMES].sort()).toEqual([...rust.keys()].sort());
    for (const [name, high] of rust) {
      const t = letterTable(name);
      expect(t.known, name).toBe(true);
      for (let b = 128; b < 256; b++) expect(t.letters[b] ?? null, `${name} byte ${b}`).toBe(high[b - 128]);
      for (let b = 32; b < 127; b++) expect(t.letters[b]).toBe(b === 0x25 && name.startsWith('cp864') ? '\u066a' : String.fromCharCode(b));
    }
  });
  it('each table has the hash the Rust side makes, all 256 places', () => {
    for (const name of TABLE_NAMES) {
      const h = createHash('sha256');
      const t = letterTable(name);
      for (let b = 0; b < 256; b++) {
        const n = Buffer.alloc(4);
        n.writeUInt32LE((b >= 32 && b !== 127 && t.letters[b]?.codePointAt(0)) || 0);
        h.update(n);
      }
      expect(t.sha, name).toBe(h.digest('hex'));
    }
    // printed by the Rust side itself (Table::sha_hex) on 2026-12-30
    expect(letterTable('cp860').sha).toBe('cf961b1029250876923555e4c303325a84da68c667b8d7c20ce1a3c583678620');
  });
  it('bytes 0 to 31 and 127 have the pictures of the old screen', () => {
    expect(letterTable('cp860').letters.slice(0, 32).join('')).toBe(' ☺☻♥♦♣♠•◘○◙♂♀♪♫☼►◄↕‼¶§▬↨↑↓→←∟↔▲▼');
    expect(letterTable('cp860').letters[127]).toBe('⌂');
  });
  it('a table nobody proved shows boxes, never a guessed letter', () => {
    const t = letterTable('860');
    expect(t.known).toBe(false);
    expect(t.glyphs[0x41]).toBeGreaterThan(0);
    for (let b = 128; b < 256; b++) expect(t.glyphs[b], `byte ${b}`).toBe(0);
  });
});

describe('every defined letter has a picture', () => {
  it('in all 24 tables', () => {
    const lacking = new Set<string>();
    for (const name of TABLE_NAMES) {
      const t = letterTable(name);
      for (let b = 0; b < 256; b++) if (t.letters[b] !== undefined && t.glyphs[b] === 0) lacking.add(t.letters[b]!);
    }
    expect([...lacking].sort()).toEqual([...LETTERS.missing].sort());
    expect(TABLE_NAMES.filter((n) => missingLetters(n).length > 0)).toEqual([]);
    expect(LETTERS.missing).toBe('');
  });
  it.each([8, 12, 16])('has source rows for every picture at width %i', (w) => {
    const rows = fontRows(w, w * 2);
    for (const c of LETTERS.letters) expect(rows.has(c), c).toBe(true);
    expect(LETTERS.own).toHaveLength(76 + 94);
  });
  it('knows its picture numbers: the first letter is picture 1, 0 is the empty box', () => {
    expect(GLYPHS.get(LETTERS.letters[0]!)).toBe(1);
    expect(GLYPHS.size).toBe(LETTERS.letters.length);
  });
});

describe('Arabic in both versions of cp864', () => {
  const arabic = new Set(['cp864', 'cp864-dosbox'].flatMap((name) =>
    letterTable(name).letters.filter((c): c is string => !!c && /[\u0600-\u06ff\ufe70-\ufeff]/.test(c))));
  // In screen order the start of a word is on the right. Its stroke goes left.
  const initial = [0xfe8b, 0xfe91, 0xfe97, 0xfe9b, 0xfe9f, 0xfea3, 0xfea7, 0xfeb3, 0xfeb7, 0xfebb, 0xfebf,
    0xfecb, 0xfecf, 0xfed3, 0xfed7, 0xfedb, 0xfedf, 0xfee3, 0xfee7, 0xfeeb, 0xfef3];
  const final = [0xfe82, 0xfe84, 0xfe88, 0xfe8e, 0xfeca, 0xfece, 0xfef0, 0xfef2, 0xfef6, 0xfef8, 0xfefa, 0xfefc];
  const both = [0x0640, 0xfe7d, 0xfecc, 0xfed0, 0xfeec];

  it('adds the Arabic pictures after the old ones so their numbers stay put', () => {
    expect(arabic.size).toBe(94);
    expect(LETTERS.letters.endsWith([...arabic].sort().join(''))).toBe(true);
    for (const c of arabic) expect(LETTERS.own).toContain(c);
  });

  it.each([8, 12, 16])('meets the next cell at the height of tatweel at width %i', async (w) => {
    const atlas = await readAtlas(atlasFile(w, w * 2), w, w * 2);
    const edge = (dots: Uint8Array, x: number) => dots.filter((_, i) => i % w === x).join('');
    const bar = atlas.dots(GLYPHS.get('\u0640')!);
    const stroke = edge(bar, 0);
    expect(stroke).toMatch(/^0+1+0+$/);
    for (let x = 1; x < w; x++) expect(edge(bar, x)).toBe(stroke);
    const blank = '0'.repeat(w * 2);
    const pictures = new Set<string>();
    for (const c of arabic) {
      const code = c.charCodeAt(0);
      const label = 'U+' + code.toString(16);
      const dots = atlas.dots(GLYPHS.get(c)!);
      expect(dots.includes(1), label).toBe(true);
      expect(dots, label).not.toEqual(atlas.dots(0));
      expect(edge(dots, 0), label).toBe(initial.includes(code) || both.includes(code) ? stroke : blank);
      expect(edge(dots, w - 1), label).toBe(final.includes(code) || both.includes(code) ? stroke : blank);
      // The two tables encode the same isolated shadda differently at byte F1.
      if (code !== 0xfe7c) {
        expect(pictures.has(dots.join('')), label).toBe(false);
        pictures.add(dots.join(''));
      }
    }
    expect(atlas.dots(GLYPHS.get('\ufe7c')!)).toEqual(atlas.dots(GLYPHS.get('\u0651')!));
  });
});

it('the written files are what atlas.py writes now', () => {
  expect(execFileSync('python3', [join(REPO, 'apps/web/src/look/fonts/atlas.py'), '--check'], { encoding: 'utf8' })).toMatch(/^up to date: 5 files/);
});

it('each font on our site has its licence beside it, and no style sheet asks another site', () => {
  const dir = join(REPO, 'apps/web/public/fonts');
  expect(readdirSync(dir).sort()).toEqual(['INSTRUMENT-SANS-LICENSE.txt', 'JERSEY-20-LICENSE.txt', 'SPLEEN-LICENSE.txt', 'spleen-12x24.png', 'spleen-16x32.png', 'spleen-8x16.png']);
  expect(readFileSync(join(dir, 'SPLEEN-LICENSE.txt'), 'utf8')).toMatch(/Frederic Cambus[\s\S]*Redistributions in binary form/);
  for (const f of ['tokens.css', 'fonts/fonts.css', 'crt/crt.css']) {
    const path = join(REPO, 'apps/web/src/look', f);
    if (existsSync(path)) expect(readFileSync(path, 'utf8'), f).not.toMatch(/https?:|url\(['"]?\/\//);
  }
});
