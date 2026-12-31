import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { ScreenState } from '../../src/look/crt/state.ts';
import sccv from './frames/sccv.json';

export const REPO = join(import.meta.dirname, '../../../..');
const FONTS = join(REPO, 'apps/web/src/look/fonts');

/** The letters as the font's own files have them, one string of . and # per row. Read here a second time, apart from atlas.py. */
export function fontRows(w: number, h: number): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const bits = (hex: string) => [...hex].map((c) => parseInt(c, 16).toString(2).padStart(4, '0')).join('').slice(0, w).replace(/0/g, '.').replace(/1/g, '#');
  const bdf = gunzipSync(readFileSync(join(FONTS, `spleen/spleen-${w}x${h}.bdf.gz`))).toString('utf8');
  for (const m of bdf.matchAll(/ENCODING (\d+)[\s\S]*?BITMAP\n([\s\S]*?)ENDCHAR/g)) out.set(String.fromCodePoint(Number(m[1])), m[2]!.trim().split('\n').map(bits));
  const size = [8, 12, 16].indexOf(w);
  const wide = Math.ceil(w / 8) * 2;
  for (const line of readFileSync(join(FONTS, 'own-letters.txt'), 'utf8').split('\n')) {
    if (!line || line.startsWith('#')) continue;
    const [code, , ...hex] = line.split(' ');
    out.set(String.fromCodePoint(parseInt(code!, 16)), (hex[size]!.match(new RegExp(`.{${wide}}`, 'g')) ?? []).map(bits));
  }
  return out;
}

export const atlasFile = (w: number, h: number) => new Uint8Array(readFileSync(join(REPO, `apps/web/public/fonts/spleen-${w}x${h}.png`)));
export const recorded = (name: string) => (JSON.parse(readFileSync(join(REPO, `packages/contract/recorded/events/${name}.json`), 'utf8')) as { value: never }).value;

/** A real screen of the 1994 program, by the name of its step. See frames/sccv.json. */
export function realScreen(step: string): ScreenState {
  const i = sccv.screens.findIndex((x) => x.step === step);
  const s = sccv.screens[i]!;
  const bytes = (b64: string) => new Uint8Array(Buffer.from(b64, 'base64'));
  return { rows: sccv.rows, cols: sccv.cols, cells: bytes(s.cells), colours: bytes(s.colours), cursor: s.cursor as [number, number], table: sccv.table, frame: i + 1 };
}
