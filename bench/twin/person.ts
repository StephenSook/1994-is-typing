// Makes the table of the cards that a person typed by hand and sent from the form, out of the files that /by-hand/?series saves. It measures nothing itself,
// and it leaves no run out.
import { CARDS, MIX, SERIES, turnAt } from '../../apps/web/src/extras/versus/cards.ts';
import { WHAT, type Run, type Side } from '../../apps/web/src/extras/versus/run.ts';

const isSide = (s: unknown) => {
  const side = s as Side | undefined;
  return side === undefined || (['seconds', 'until', 'keys', 'taps', 'wrong', 'help'] as const).every((k) => Number.isFinite(side[k]) && side[k] >= 0)
    && (['stopped', 'helped', 'away', 'right', 'there'] as const).every((k) => typeof side[k] === 'boolean') && typeof side.check === 'string' && Array.isArray(side.differs);
};
/** Every run of these files, each one once. A file that we cannot read whole stops everything, because a table without it would look complete. */
export function readRuns(files: readonly { name: string; text: string }[]): Run[] {
  const all = new Map<string, Run>();
  for (const { name, text } of files) {
    const { what, version, runs } = JSON.parse(text) as { what?: string; version?: number; runs?: Run[] };
    if (what !== WHAT || version !== 2 || !Array.isArray(runs)) throw new Error(`${name} is no file of /by-hand`);
    for (const run of runs) {
      if (!run.id || !CARDS[run.card] || !/^\d{4}-\d\d-\d\d$/.test(run.day) || !['hand', 'form'].includes(run.first) || (run.card > 0 && typeof run.knew !== 'boolean') || !isSide(run.hand) || !isSide(run.form)) throw new Error(`${name}: a run is not as it must be`);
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
const numbers = (s: Side | undefined) => (s ? `${s.seconds.toFixed(1)}, ${s.stopped ? 'stopped' : s.until.toFixed(1)}, ${s.keys}, ${s.taps}, ${s.wrong}, ${s.help}` : '');
const notes = ({ hand, form }: Run) => (['hand', 'form'] as const).flatMap((way) => {
  const side = { hand, form }[way];
  const name = way === 'hand' ? 'By hand' : 'Form';
  if (!side) return [];
  return [
    ...side.differs.map((d) => `${name}: ${d.key} is "${d.found}" and not "${d.asked}"`), ...(side.right || side.stopped || side.differs.length ? [] : [`${name}: ${side.check}`]),
    ...(side.helped ? [`${name}: words were pasted or filled in`] : []), ...(side.away ? [`${name}: the page was not in front for a while`] : []),
  ];
}).join('. ').replaceAll('|', '/');

/** Written before the first run. What is changed after it goes into CHANGES, with the day and the reason. */
const RULES = `## The rules, written before the first run

- ${SERIES.length} cards of invented people (\`apps/web/src/extras/versus/cards.ts\`). Each card is typed once by hand into the real old program, and once into our form.
- The order is mixed by a fixed number, ${MIX}: the cards, and which side goes first. ${SERIES.filter((t) => t.first === 'hand').length} of the ${SERIES.length} go by hand first.
- No step is shown on either side. The person sees the card, the goal and the real screen. A button shows the next step, on both sides, for that one step, and each time is counted.
- By hand the start is the main menu of the old program, as in the shop after it was started. From the form the start is our empty form.
- One rule for the time of both sides: the clock starts when the start screen is in front of the person, the person's time ends with the key or tap that saves, and the second time ends when the entry is in the file.
- "In the file" is known in two ways. By hand: the old program is back at its menu, after one more key. From the form: our line says that the entry is saved, and that includes its own checks.
- The form may be slower until the entry is in the file. Our machine starts to type only after Save, and then it checks.
- Every run is published, also the stopped ones, the ones that were left in the middle and the ones with a wrong record. No card is done a second time in place of a bad run.
- These numbers are reported for each side, with the middle, the smallest and the largest: seconds of the person's time, seconds until it is in the file, keys, taps, wrong keys, how often help was needed. And how many records were found in the file as the card says.
- The middle takes every run that came to an end, also with a wrong record or with help. A stopped run has no time of a whole entry, so it is in the list and in the counts, and not in the middle.
- A wrong key is one that the card does not ask for at that place. Keys that take something back or move are counted as keys, and not as wrong. The card names no customer number, as in the shop, so every free number is right.
- One judge decides both sides (\`bench/twin/judge.ts\`): the shared checker, the old customers, the other files, and the record opened again in a fresh old computer. A run over midnight counts, with the date of its first or its last day.
- It is one person, who built the form. Before the first card the page asks if this person has used the old program before, and the answer stands with the results. With every card the person knows both sides better.
- Nothing in these rules, the cards or the way of counting is changed after the first run without a line under "Changed after the first run".
`;
const CHANGES: readonly string[] = [];

export function personTable(runs: readonly Run[]): string {
  const series = runs.filter((r) => r.card > 0);
  const rules = [RULES, '## Changed after the first run', '', ...(CHANGES.length ? CHANGES.map((c) => `- ${c}`) : [series.length ? 'Nothing.' : 'Nothing, and there is no run yet.']), ''];
  const lines = ['# One person: by hand, and from the form', ''];
  if (!series.length) return [...lines, 'No run is here yet, so there is no result. These are the rules for the runs.', '', ...rules].join('\n');
  const both = (way: 'hand' | 'form', list: readonly Run[] = series) => list.flatMap((r) => { const s = r[way]; return s && !s.stopped ? [s] : []; });
  const missing = SERIES.filter((t) => !series.some((r) => r.card === t.card)).length;
  const row = (name: string, of: (side: Side[]) => string) => `| ${name} | ${of(both('hand'))} | ${of(both('form'))} |`;
  const ofFirst = (way: 'hand' | 'form', first: 'hand' | 'form') => secs(both(way, series.filter((r) => r.first === first)).map((s) => s.seconds));
  const ends = (way: 'hand' | 'form', is: string) => series.filter((r) => end(r[way]) === is).length;
  return [
    ...lines,
    `**One person typed here, on ${[...new Set(series.map((r) => r.day))].sort().join(', ')}.** It is the person who built this, so nobody can read from it how long other people take. Had this person used the old program before the first card? ${[...new Set(series.map((r) => (r.knew ? 'Yes' : 'No')))].join(' and ')}. ${series.length} runs of ${SERIES.length} invented cards${missing ? `, and ${missing} cards were not done` : ''}.${series.some((r) => r.touch) ? ` ${series.filter((r) => r.touch).length} runs were on a touch screen.` : ''}`,
    '',
    'Each card went into the real old program by hand, with its own keys, and through our form. The page `/by-hand/?series` counted. The rules below were written before the first run.',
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
    row('Times help was needed', (s) => spread(s.map((x) => x.help))),
    `| Right in the file | ${ends('hand', 'right')} of ${series.length} | ${ends('form', 'right')} of ${series.length} |`,
    '', 'The second time the person knows the card already. So here are the seconds of the person once more, by who went first:', '',
    '| | By hand | From the form |', '|---|---|---|',
    `| By hand first | ${ofFirst('hand', 'hand')} | ${ofFirst('form', 'hand')} |`, `| The form first | ${ofFirst('hand', 'form')} | ${ofFirst('form', 'form')} |`,
    '', '## Every run', '',
    '| Run | Card | First | By hand: seconds, until it was in the file, keys, taps, wrong keys, help | How it ended | Form: seconds, until it was in the file, keys, taps, wrong keys, help | How it ended | Notes |', '|---|---|---|---|---|---|---|---|',
    ...series.map((r, i) => {
      const [h, f] = [r.hand, r.form];
      // The list of turns says who had to go first.
      const other = turnAt(SERIES.findIndex((t) => t.card === r.card) + 1).first !== r.first ? 'The order is not the one of the list' : '';
      return `| ${i + 1} | ${r.card} | ${r.first === 'hand' ? 'by hand' : 'form'} | ${numbers(h)} | ${end(h)} | ${numbers(f)} | ${end(f)} | ${[notes(r), other].filter(Boolean).join('. ')} |`;
    }),
    '', ...rules,
    'The numbers behind this page are in `by-hand.json` beside it. Make it again with `make by-hand`.', '',
  ].join('\n');
}
