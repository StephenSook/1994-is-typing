// Makes the table of the cards that a person typed by hand and sent from the form, out of the files that /by-hand/?series saves. It measures nothing itself,
// and it leaves no run out.
import { CARDS, SERIES, turnAt } from '../../apps/web/src/extras/versus/cards.ts';
import { WHAT, type Run, type Side } from '../../apps/web/src/extras/versus/run.ts';

const isSide = (s: unknown) => {
  const side = s as Side | undefined;
  return side === undefined || (['seconds', 'until', 'keys', 'taps', 'wrong'] as const).every((k) => Number.isFinite(side[k]) && side[k] >= 0)
    && (['stopped', 'helped', 'away', 'right', 'there'] as const).every((k) => typeof side[k] === 'boolean') && typeof side.check === 'string' && Array.isArray(side.differs);
};
/** Every run of these files, each one once. A file that we cannot read whole stops everything, because a table without it would look complete. */
export function readRuns(files: readonly { name: string; text: string }[]): Run[] {
  const all = new Map<string, Run>();
  for (const { name, text } of files) {
    const { what, version, runs } = JSON.parse(text) as { what?: string; version?: number; runs?: Run[] };
    if (what !== WHAT || version !== 1 || !Array.isArray(runs)) throw new Error(`${name} is no file of /by-hand`);
    for (const run of runs) {
      if (!run.id || !CARDS[run.card] || !/^\d{4}-\d\d-\d\d$/.test(run.day) || !['hand', 'form'].includes(run.first) || !isSide(run.hand) || !isSide(run.form)) throw new Error(`${name}: a run is not as it must be`);
      const old = all.get(run.id);
      // A later file of the same series holds the same runs again. Two different ones under one number would be a changed result.
      const whole = (r: Run | undefined) => !!r?.hand && !!r.form;
      if (whole(old) && whole(run) && JSON.stringify(old) !== JSON.stringify(run)) throw new Error(`${name}: run ${run.id} is not the same as in another file`);
      if (!whole(old)) all.set(run.id, run);
    }
  }
  return [...all.values()];
}

export const middle = (list: readonly number[]) => {
  const s = [...list].sort((a, b) => a - b);
  const half = s.length >> 1;
  return s.length % 2 ? s[half]! : (s[half - 1]! + s[half]!) / 2;
};
const one = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const spread = (list: readonly number[]) => (list.length ? `${one(middle(list))} (${one(Math.min(...list))} to ${one(Math.max(...list))})` : 'none');
const secs = (list: readonly number[]) => (list.length ? `${middle(list).toFixed(1)} (${Math.min(...list).toFixed(1)} to ${Math.max(...list).toFixed(1)})` : 'none');

const end = (s: Side | undefined) => (!s ? 'not finished' : s.stopped ? 'stopped' : s.right ? 'right' : s.there ? 'wrong in the file' : 'not in the file');
const notes = ({ hand, form }: Run) => (['hand', 'form'] as const).flatMap((way) => {
  const side = { hand, form }[way];
  const name = way === 'hand' ? 'By hand' : 'Form';
  if (!side) return [];
  return [
    ...side.differs.map((d) => `${name}: ${d.key} is "${d.found}" and not "${d.asked}"`), ...(side.right || side.stopped || side.differs.length ? [] : [`${name}: ${side.check}`]),
    ...(side.helped ? [`${name}: words were pasted or filled in`] : []), ...(side.away ? [`${name}: the page was not in front for a while`] : []),
  ];
}).join('. ').replaceAll('|', '/');

export function personTable(runs: readonly Run[]): string {
  const series = runs.filter((r) => r.card > 0);
  const lines = ['# One person: by hand, and from the form', ''];
  if (!series.length) return [...lines, 'No run is here yet, so this page says nothing.', ''].join('\n');
  const both = (way: 'hand' | 'form', list: readonly Run[] = series) => list.flatMap((r) => { const s = r[way]; return s && !s.stopped ? [s] : []; });
  const missing = SERIES.filter((t) => !series.some((r) => r.card === t.card)).length;
  const row = (name: string, of: (side: Side[]) => string) => `| ${name} | ${of(both('hand'))} | ${of(both('form'))} |`;
  const ofFirst = (way: 'hand' | 'form', first: 'hand' | 'form') => secs(both(way, series.filter((r) => r.first === first)).map((s) => s.seconds));
  const ends = (way: 'hand' | 'form', is: string) => series.filter((r) => end(r[way]) === is).length;
  return [
    ...lines,
    `**One person typed here, on ${[...new Set(series.map((r) => r.day))].sort().join(', ')}.** It is the person who built this, so nobody can read from it how long other people take. ${series.length} runs of ${SERIES.length} invented cards${missing ? `, and ${missing} cards were not done` : ''}.${series.some((r) => r.touch) ? ` ${series.filter((r) => r.touch).length} runs were on a touch screen.` : ''}`,
    '',
    'Each card went into the real old program by hand, with its own keys, and through our form. The page `/by-hand/?series` counted. The order was mixed once and written down before the first run (`apps/web/src/extras/versus/cards.ts`). One line above the old screen told the person the next key, which makes the hand side faster than it is without help. Starting the old program is in no number.',
    '',
    'The same judge looked at both books (`bench/twin/judge.ts`): the shared checker, the old customers, the other files, and the record opened again in a fresh old computer.',
    '',
    '## The middle and the spread', '',
    'The middle of all runs that came to an end, also of those with a wrong record. In brackets the smallest and the largest. A time that somebody stopped is no time of an entry, so it is only in the list below.', '',
    '| | By hand | From the form |', '|---|---|---|',
    row('Runs that came to an end', (s) => `${s.length} of ${series.length}`),
    row('Seconds of the person', (s) => secs(s.map((x) => x.seconds))),
    row('Seconds until it was in the file', (s) => secs(s.map((x) => x.until))),
    row('Keys', (s) => spread(s.map((x) => x.keys))),
    row('Taps', (s) => spread(s.map((x) => x.taps))),
    row('Wrong keys', (s) => spread(s.map((x) => x.wrong))),
    `| Right in the file | ${ends('hand', 'right')} of ${series.length} | ${ends('form', 'right')} of ${series.length} |`,
    '', 'The second time the person knows the card already. So here are the seconds of the person once more, by who went first:', '',
    '| | By hand | From the form |', '|---|---|---|',
    `| By hand first | ${ofFirst('hand', 'hand')} | ${ofFirst('form', 'hand')} |`, `| The form first | ${ofFirst('hand', 'form')} | ${ofFirst('form', 'form')} |`,
    '', '## Every run', '',
    '| Run | Card | First | By hand: seconds, keys, wrong keys | How it ended | Form: seconds, until it was in the file, keys, taps, wrong keys | How it ended | Notes |', '|---|---|---|---|---|---|---|---|',
    ...series.map((r, i) => {
      const [h, f] = [r.hand, r.form];
      // The list of turns says who had to go first.
      const other = turnAt(SERIES.findIndex((t) => t.card === r.card) + 1).first !== r.first ? 'The order is not the one of the list' : '';
      return `| ${i + 1} | ${r.card} | ${r.first === 'hand' ? 'by hand' : 'form'} | ${h ? `${h.seconds.toFixed(1)}, ${h.keys}, ${h.wrong}` : ''} | ${end(h)} | ${f ? `${f.seconds.toFixed(1)}, ${f.stopped ? 'stopped' : f.until.toFixed(1)}, ${f.keys}, ${f.taps}, ${f.wrong}` : ''} | ${end(f)} | ${[notes(r), other].filter(Boolean).join('. ')} |`;
    }),
    '', 'The numbers behind this page are in `by-hand.json` beside it. Make it again with `make by-hand`.', '',
  ].join('\n');
}
