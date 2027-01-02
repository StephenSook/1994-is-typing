// Puts /learn into the build, with the results of all programs from docs/results/finder.json. No number of them is typed here.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin, UserConfig } from 'vite';

/** One program that the learner was tried on, with its last full round. */
export interface Tried {
  id: string; name: string; country?: string; year?: number; home?: string; learned: boolean;
  test: [number, number] | null; unseen: [number, number] | null;
  bytes: [number, number] | null; boxes: [number, number];
  person: { keys: number; answers: number; texts: number; layout: boolean };
  /** Nobody who built the learner knew this one before its test. */
  sealed?: true;
  /** The record does not say in full that the bad record was refused. Then the card does not say that every check passed. */
  unsure?: true;
}
interface Row {
  program: string; published: boolean;
  final: {
    saved: string; unseen: string; badRecord: string | null; understood: { bytes: number; of: number } | null; boxes: { found: number; withColumn: number };
    givenByPerson: { keysToTheForm: number; keysToShowARecord: number; answers: number; texts: number; layout: boolean };
  };
}

const repo = resolve(import.meta.dirname, '../../../..');
const read = (path: string): unknown => JSON.parse(readFileSync(resolve(repo, path), 'utf8'));
/** The only words of a record that stand for a clean refusal. Every other text, "refused or flagged" too, is no proof. */
const CLEAN = /^refused: its box did not take letter \d+ of \d+$/;
/** "5 of 5". A test that was never reached has no count. */
const count = (text: string): [number, number] | null => { const m = /^(\d+) of (\d+)$/.exec(text); return m && [Number(m[1]), Number(m[2])]; };

/** The sealed program, from the first test in docs/results/blind.md. Its last run counts, as with the others. A line that is not found stops the build. */
function readSealed(): Tried {
  const page = readFileSync(resolve(repo, 'docs/results/blind.md'), 'utf8').split('# The second blind test')[0]!;
  const find = (what: RegExp) => { const m = what.exec(page); if (!m) throw Error(`docs/results/blind.md does not say ${what}`); return m; };
  const last = (row: string) => find(new RegExp(`^\\| ${row} \\|.*\\| ([^|]+) \\|$`, 'm'))[1]!;
  const [, name, year] = find(/^The program is (\w+), .*Its screen says (\d{4})/m);
  const [found, of] = count(last('Real boxes found'))!;
  const keys = [find(/`([^`]+)` to the form/)[1]!, find(/`([^`]+)` to look at/)[1]!].join(' ').split(' ').length;
  return {
    id: name!.toLowerCase(), name: name!, year: Number(year), home: find(/https:\/\/github\.com\/[\w/-]+/)[0], learned: last('Form written') !== 'no', sealed: true,
    test: null, unseen: null, bytes: null, boxes: [found, of], person: { keys, answers: page.match(/answered the question of the learner/g)?.length ?? 0, texts: 0, layout: false },
  };
}

export function readTried(): Tried[] {
  const { product, evaluation } = read('docs/results/finder.json') as { product: Row[]; evaluation: Row[] };
  const { programs } = read('docs/proof/numbers.json') as { programs: { id: string; name: string; country: string; year: number; home: string }[] };
  const rows = [...product, ...evaluation.filter((e) => !product.some((p) => p.program === e.program))];
  return [...rows.map(({ program, published, final: { saved, unseen, badRecord, understood, boxes, givenByPerson: g } }): Tried => {
    const known = programs.find((p) => p.id === program);
    return {
      id: program, name: known?.name ?? program.toUpperCase(), country: known?.country, year: known?.year, home: known?.home, learned: published,
      ...(published && !CLEAN.test(badRecord ?? '') && { unsure: true }),
      test: count(saved), unseen: count(unseen), bytes: understood && [understood.bytes, understood.of], boxes: [boxes.withColumn, boxes.found],
      person: { keys: g.keysToTheForm + g.keysToShowARecord, answers: g.answers, texts: g.texts, layout: g.layout },
    };
  }), readSealed()];
}

const NAME = 'virtual:tried';
const plugin: Plugin = {
  name: 'learn',
  resolveId: (id) => (id === NAME ? `\0${NAME}` : undefined),
  load: (id) => (id === `\0${NAME}` ? `export default ${JSON.stringify(readTried())}` : undefined),
};

export const withLearn = <T extends UserConfig>(config: T): T => {
  const rolldownOptions = config.build?.rolldownOptions;
  const input = { ...(rolldownOptions?.input as Record<string, string>), learn: 'learn/index.html' };
  return { ...config, plugins: [...(config.plugins ?? []), plugin], build: { ...config.build, rolldownOptions: { ...rolldownOptions, input } } };
};
