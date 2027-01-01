// One saved screen: is it an error that we know, and does it tell its keys?
import type { Finding } from '../extras/fit/verdict';
import type { Frame, Rules } from '../learn/rules';
import { KEY } from './doctor';

/** The letter tables of old computers, the most common first. */
const TABLES = ['cp437', 'cp850', 'cp860', 'cp852', 'cp857', 'cp863', 'cp865', 'cp861', 'cp775', 'cp866', 'cp855', 'cp1125', 'cp737', 'cp869', 'cp862'];

/** The screen as bytes of one old table. A letter that no table has comes back in `lacks`. */
function cellsOf({ lines, old }: { lines: string[]; old: boolean }, rows: number, rules: Rules): { table: string; bytes: number[] } | { lacks: string } {
  // eslint-disable-next-line no-control-regex
  const text = Array.from({ length: rows }, (_, r) => { const line = lines[r] ?? ''; return line + ' '.repeat(80 - [...line].length); }).join('').replace(/[\0-\x1f]/g, ' ');
  if (old) return { table: 'cp437', bytes: Array.from(text, (c) => c.charCodeAt(0)) };
  for (const table of TABLES) {
    const bytes = rules.ask('encode', { table, text });
    if (bytes?.length === rows * 80) return { table, bytes };
  }
  const odd = [...new Set(text)].filter((c) => c > '~');
  const none = odd.filter((c) => TABLES.every((table) => !rules.ask('encode', { table, text: c })));
  return { lacks: (none.length ? none : odd).slice(0, 6).join(' ') };
}

/** As the old runtime prints it: at the start of a line, a number, and then an address or the end of the line. It can go over two lines. */
const LIVE = /^\s*(run-?time\s+error:?\s*\d{1,3})(\s+at\s+[0-9a-f]{4}:[0-9a-f]{4})?\.?[^\S\n]*$/im;
/** The same words anywhere else, as in a help text. */
const NAMED = /run-?time error:? ?\d{1,3}\b/i;

/** One saved screen: is it an error that we know, and does it tell its keys? */
export function screen(got: { lines: string[]; old: boolean }, rules: Rules): Finding[] {
  // A program may put its error over two lines, or more than one blank between two words.
  const text = got.lines.join(' ').replace(/\s+/g, ' ');
  const rows = [25, 43, 50].find((n) => got.lines.length <= n)!;
  const out: Finding[] = [{ point: 'screen', when: 'seen' }];
  const error = LIVE.exec(got.lines.join('\n'))?.[1]?.replace(/\s+/g, ' ');
  const named = NAMED.exec(text)?.[0];
  if (error) out.push({ point: 'screen', when: 'error', values: { what: error } });
  else if (named) out.push({ point: 'screen', when: 'named', values: { what: named } });
  if (/(not enough|insufficient|out of) memory|too big to fit in memory/i.test(text)) out.push({ point: 'memory', when: 'said' });
  const key = KEY.exec(text)?.[1];
  if (key) out.push({ point: 'key', when: 'seen', values: { what: key } });
  if (out.length > 1) return out;
  const cells = cellsOf(got, rows, rules);
  if ('lacks' in cells) return [...out, { point: 'keys', when: 'odd', values: { what: cells.lacks } }];
  const { table, bytes } = cells;
  const frame: Frame = { rows, cursor: [0, 0], cells: bytes.map((n) => n.toString(16).padStart(2, '0')).join(''), colours: '07'.repeat(rows * 80) };
  const keys = rules.ask('look', { frame, table }).keys;
  // The same old byte is another letter in another table. Then the key is named without its word.
  const what = [...new Set(keys.map((k) => (got.old && /[^ -~]/.test(k.word) ? k.key : `${k.key} ${k.word}`.trim())))].slice(0, 4).join(', ');
  out.push(keys.length ? { point: 'keys', when: 'some', values: { what } } : { point: 'keys', when: 'none' });
  return out;
}
