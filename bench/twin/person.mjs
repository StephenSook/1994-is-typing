// The 20 cards of a person, as a table.
//   pnpm exec node bench/twin/person.mjs FILE...   reads the files that /by-hand/?series saved, and writes docs/results/by-hand.json and by-hand.md
//   make by-hand                                   makes the table again from the kept runs. Without one it has only the rules
/* eslint-disable no-console */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fileOf } from '../../apps/web/src/extras/versus/run.ts';
import { personTable, readRuns } from './person.ts';

const at = (name) => fileURLToPath(new URL(`../../docs/results/${name}`, import.meta.url));
const kept = at('by-hand.json');
// The kept runs are always read too, so a new file can add runs and never take one away.
const files = [...(existsSync(kept) ? [kept] : []), ...process.argv.slice(2)];
const runs = readRuns(files.map((path) => ({ name: basename(path), text: readFileSync(path, 'utf8') })));
if (runs.length) writeFileSync(kept, fileOf(runs));
writeFileSync(at('by-hand.md'), personTable(runs));
console.log(`${runs.length} runs, docs/results/by-hand.md${runs.length ? '' : ': only the rules. Open /by-hand/?series, type the cards, and give this script the file that the page saves.'}`);
