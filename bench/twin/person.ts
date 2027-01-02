// Makes the table of the cards that a person typed by hand and sent from the form, out of the files that /by-hand/?series saves. It measures nothing itself,
// and it leaves no run out.
import { isDeepStrictEqual } from 'node:util';
import sccv from '../../programs/sccv/form.json' with { type: 'json' };
import { MIX, SERIES } from '../../apps/web/src/extras/versus/cards.ts';
import { VERSION, WHAT, type Run, type Side, type Way } from '../../apps/web/src/extras/versus/run.ts';

const WAYS = ['hand', 'form'] as const;
type Shape = Record<string, (v: unknown) => boolean>;
const yesNo = (v: unknown) => typeof v === 'boolean';
const words = (v: unknown) => typeof v === 'string';
const count = (v: unknown) => Number.isSafeInteger(v) && (v as number) >= 0;
const time = (v: unknown) => Number.isFinite(v) && (v as number) >= 0;
const maybe = (is: (v: unknown) => boolean) => (v: unknown) => v === undefined || is(v);
const isA = (v: unknown, shape: Shape) => typeof v === 'object' && v !== null && !Array.isArray(v) && Object.keys(v).every((k) => Object.hasOwn(shape, k)) && Object.entries(shape).every(([k, is]) => is((v as Record<string, unknown>)[k]));
const isDay = (v: unknown) => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);

const DIFFERS: Shape = { key: (v) => sccv.fields.some((f) => f.key === v), asked: words, found: words };
const SIDE: Shape = {
  seconds: time, until: maybe(time), keys: count, taps: count, help: count, stopped: yesNo, helped: yesNo, away: yesNo,
  right: yesNo, there: yesNo, check: words, book: maybe((v) => /^[0-9a-f]{64}$/.test(String(v))), differs: (v) => Array.isArray(v) && v.every((d) => isA(d, DIFFERS)),
};
function isSide(v: unknown) {
  if (!isA(v, SIDE)) return false;
  const s = v as Side;
  if (s.until !== undefined && (s.until < s.seconds || s.stopped || !s.there)) return false;
  return s.right ? s.check === 'accepted' && s.there && !s.differs.length : s.check.startsWith('refused');
}
const RUN: Shape = {
  id: (v) => words(v) && v !== '', day: isDay, card: count, first: (v) => WAYS.includes(v as Way), touch: yesNo, knew: yesNo,
  left: (v) => Array.isArray(v) && new Set(v).size === v.length && v.every((w) => WAYS.includes(w as Way)), hand: maybe(isSide), form: maybe(isSide),
};
function isRun(v: unknown): v is Run {
  if (!isA(v, RUN)) return false;
  const r = v as Run;
  // The card and the side that goes first are those of the list, and a side with a result was not left in the middle.
  return SERIES.some((t) => t.card === r.card && t.first === r.first) && !r.left.some((w) => r[w]);
}
/** Every run of these files, each card once. A file that is not exactly as the page writes it stops everything, because a table without it would look complete. */
export function readRuns(files: readonly { name: string; text: string }[]): Run[] {
  const all = new Map<number, Run>();
  for (const { name, text } of files) {
    let file: unknown;
    try { file = JSON.parse(text); } catch { throw new Error(`${name} cannot be read`); }
    if (!isA(file, { what: (v) => v === WHAT, version: (v) => v === VERSION, runs: Array.isArray })) throw new Error(`${name} is no file of /by-hand`);
    const here = new Set<number>();
    for (const run of (file as { runs: unknown[] }).runs) {
      if (!isRun(run)) throw new Error(`${name}: a run is not as it must be`);
      if (here.has(run.card)) throw new Error(`${name}: card ${run.card} is there twice`);
      here.add(run.card);
      const old = all.get(run.card);
      if (!old) { all.set(run.card, run); continue; }
      // A later file of the same series holds the same runs again, and maybe a side more. What is there already stays.
      const plain = ({ id, day, card, first, touch, knew }: Run) => ({ id, day, card, first, touch, knew });
      if (!isDeepStrictEqual(plain(old), plain(run)) || WAYS.some((w) => old[w] && run[w] && !isDeepStrictEqual(old[w], run[w]))) throw new Error(`${name}: card ${run.card} is not the same as in another file`);
      const [hand, form] = [old.hand ?? run.hand, old.form ?? run.form];
      const left = WAYS.filter((w) => !{ hand, form }[w] && (old.left.includes(w) || run.left.includes(w)));
      all.set(run.card, { ...plain(old), left, ...(hand && { hand }), ...(form && { form }) });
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

const end = (r: Run, way: Way) => { const s = r[way]; return !s ? (r.left.includes(way) ? 'left in the middle' : 'not begun') : s.stopped ? 'stopped' : s.right ? 'right' : s.there ? 'wrong in the file' : 'not in the file'; };
const numbers = (s: Side | undefined) => (s ? `${s.seconds.toFixed(1)}, ${s.stopped ? 'stopped' : s.until?.toFixed(1) ?? 'not in the file'}, ${s.keys}, ${s.taps}, ${s.help}` : '');
const notes = ({ hand, form }: Run) => (['hand', 'form'] as const).flatMap((way) => {
  const side = { hand, form }[way];
  const name = way === 'hand' ? 'By hand' : 'Form';
  if (!side) return [];
  return [
    ...side.differs.map((d) => `${name}: ${d.key} is "${d.found}" and not "${d.asked}"`), ...(side.right || side.stopped || side.differs.length ? [] : [`${name}: ${side.check}`]),
    ...(side.helped ? [`${name}: words were pasted or filled in`] : []), ...(side.away ? [`${name}: the page was hidden for a while, so its times are not in the middle`] : []),
  ];
}).join('. ').replaceAll('|', '/');

/** Written before the first run. What is changed after it goes into CHANGES, with the day and the reason. */
const RULES = `## The rules, written before the first run

- ${SERIES.length} cards of invented people (\`apps/web/src/extras/versus/cards.ts\`). Each card is typed once by hand into the real old program, and once into our form.
- The order is mixed by a fixed number, ${MIX}: the cards, and which side goes first. ${SERIES.filter((t) => t.first === 'hand').length} of the ${SERIES.length} go by hand first.
- No step is shown on either side. The person sees the card, the goal and the real screen. A button shows the next step, on both sides, for that one step, and each time is counted.
- By hand the start is the main menu of the old program, as in the shop after it was started. From the form the start is our empty form.
- One rule for the time of both sides: the clock starts when the start screen is in front of the person, the person's time ends with the key or tap that saves, and the second time ends when the entry is in the file. It starts only when the page is seen.
- "In the file" is known in two ways. By hand: the old program is back at its menu, after one more key. From the form: our line says that the entry is saved, and that includes its own checks. No new record in the file, or an entry that our line refused: then there is no such time, and the table says "not in the file".
- The form may be slower until the entry is in the file. Our machine starts to type only after Save, and then it checks.
- Every run is published, also the stopped ones, the ones that were left in the middle and the ones with a wrong record. No card is done a second time in place of a bad run.
- These numbers are reported for each side, with the middle, the smallest and the largest: seconds of the person's time, seconds until it is in the file, keys, taps, how often help was needed. And how many records were found in the file as the card says.
- The middle takes every run that came to an end, also with a wrong record or with help. A stopped run has no time of a whole entry, so it is in the list and in the counts, and not in the middle. The same goes for a run during which the page was hidden: it is marked in the list.
- One way of counting for both sides: every letter that arrives in a box is one key, and every other key is one when it goes down. An accent that is put together is two, its mark and the letter. Keys that take something back count too. A finger or the mouse is a tap and no key. Words that were pasted, filled in or put in by the keyboard are marked.
- Wrong keys are not counted. The old program and the form ask for different keys, so one fair rule for both was not found. What counts is whether the record is as the card says.
- The card names no customer number, as in the shop, so every free number is right. F1 of the old program works. F2 (the calculator) and Alt+X (the end of the program) lead out of the entry, so they do nothing here, and the page says so.
- The cards come in the order of the list, in one tab. A card or a side that was begun is not given again, also when the page was closed in the middle.
- The files of the page are published as they are. The script stops at a file that does not fit together, but it cannot find every file that somebody changed by hand.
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
  const ended = (way: Way, list: readonly Run[] = series) => list.flatMap((r) => { const s = r[way]; return s && !s.stopped ? [s] : []; });
  const both = (way: Way, list?: readonly Run[]) => ended(way, list).filter((s) => !s.away);
  const missing = SERIES.filter((t) => !series.some((r) => r.card === t.card)).length;
  const row = (name: string, of: (side: Side[]) => string) => `| ${name} | ${of(both('hand'))} | ${of(both('form'))} |`;
  const ofFirst = (way: Way, first: Way) => secs(both(way, series.filter((r) => r.first === first)).map((s) => s.seconds));
  const ends = (way: Way, is: string) => series.filter((r) => end(r, way) === is).length;
  return [
    ...lines,
    `**One person typed here, on ${[...new Set(series.map((r) => r.day))].sort().join(', ')}.** It is the person who built this, so nobody can read from it how long other people take. Had this person used the old program before the first card? ${[...new Set(series.map((r) => (r.knew ? 'Yes' : 'No')))].join(' and ')}. ${series.length} runs of ${SERIES.length} invented cards${missing ? `, and ${missing} cards were not done` : ''}.${series.some((r) => r.touch) ? ` ${series.filter((r) => r.touch).length} runs were on a touch screen.` : ''}`,
    '',
    'Each card went into the real old program by hand, with its own keys, and through our form. The page `/by-hand/?series` counted. The rules below were written before the first run.',
    '',
    '## The middle and the spread', '',
    'The middle of all runs that came to an end, also of those with a wrong record. In brackets the smallest and the largest. A time that somebody stopped is no time of an entry, and while the page was hidden nobody typed, so these are only in the list below.', '',
    '| | By hand | From the form |', '|---|---|---|',
    `| Runs that came to an end | ${ended('hand').length} of ${series.length} | ${ended('form').length} of ${series.length} |`,
    `| Of these, with a hidden page | ${ended('hand').filter((s) => s.away).length} | ${ended('form').filter((s) => s.away).length} |`,
    row('Seconds of the person', (s) => secs(s.map((x) => x.seconds))),
    row('Seconds until it was in the file', (s) => secs(s.flatMap((x) => x.until ?? []))),
    row('Keys', (s) => spread(s.map((x) => x.keys))),
    row('Taps', (s) => spread(s.map((x) => x.taps))),
    row('Times help was needed', (s) => spread(s.map((x) => x.help))),
    `| Right in the file | ${ends('hand', 'right')} of ${series.length} | ${ends('form', 'right')} of ${series.length} |`,
    '', 'The second time the person knows the card already. So here are the seconds of the person once more, by who went first:', '',
    '| | By hand | From the form |', '|---|---|---|',
    `| By hand first | ${ofFirst('hand', 'hand')} | ${ofFirst('form', 'hand')} |`, `| The form first | ${ofFirst('hand', 'form')} | ${ofFirst('form', 'form')} |`,
    '', '## Every run', '',
    '| Run | Card | First | By hand: seconds, until it was in the file, keys, taps, help | How it ended | Form: seconds, until it was in the file, keys, taps, help | How it ended | Notes |', '|---|---|---|---|---|---|---|---|',
    ...series.map((r, i) => {
      const [h, f] = [r.hand, r.form];
      return `| ${i + 1} | ${r.card} | ${r.first === 'hand' ? 'by hand' : 'form'} | ${numbers(h)} | ${end(r, 'hand')} | ${numbers(f)} | ${end(r, 'form')} | ${notes(r)} |`;
    }),
    '', ...rules,
    'The numbers behind this page are in `by-hand.json` beside it. Make it again with `make by-hand`.', '',
  ].join('\n');
}
