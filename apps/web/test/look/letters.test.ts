import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GLYPHS, LETTERS, letterTable, missingLetters, TABLE_NAMES } from '../../src/look/crt/letters.ts';
import { fontRows, REPO } from './spleen-files.ts';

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

describe('every letter has a picture or is on the missing list', () => {
  it('in all 24 tables', () => {
    const lacking = new Set<string>();
    for (const name of TABLE_NAMES) {
      const t = letterTable(name);
      for (let b = 0; b < 256; b++) if (t.letters[b] !== undefined && t.glyphs[b] === 0) lacking.add(t.letters[b]!);
    }
    expect([...lacking].sort()).toEqual([...LETTERS.missing].sort());
    // only the Arabic letters are missing
    expect(TABLE_NAMES.filter((n) => missingLetters(n).length > 0)).toEqual(['cp864', 'cp864-dosbox']);
    expect(LETTERS.missing).toMatch(/^[\u0600-\u06ff\ufe70-\ufeff]{94}$/);
  });
  it('a missing letter is really in no font file, and our own letters are not in Spleen', () => {
    const rows = fontRows(8, 16);
    for (const c of LETTERS.missing) expect(rows.has(c), c).toBe(false);
    for (const c of LETTERS.letters) expect(rows.has(c), c).toBe(true);
    expect(LETTERS.own).toHaveLength(76);
  });
  it('knows its picture numbers: the first letter is picture 1, 0 is the empty box', () => {
    expect(GLYPHS.get(LETTERS.letters[0]!)).toBe(1);
    expect(GLYPHS.size).toBe(LETTERS.letters.length);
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
