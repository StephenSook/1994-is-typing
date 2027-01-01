// Two tabs, another shop, practice, rights that go and come back, another machine, late, lost and double answers, and any order of them.
import { expect, it, vi } from 'vitest';
import { maySee } from '../../src/app/now';
import { copiesOf } from '../../src/look/desktop/copies';
import { open, stands, stateOf, type Question } from '../../src/desk/history/asked';
import { compare, momentsOf } from '../../src/desk/history/moments';
import { cutSaid, wishSaid } from '../../src/desk/history/said';
import { form } from './facts';
import { run, type Show } from './model';

vi.mock('../../src/app/now', async (original) => {
  const real = await original<typeof import('../../src/app/now')>();
  const { names } = await import('./names');
  return {
    ...real,
    /** The receipts get what only the newer contract has. And a line that was left does not write any more, as in useLine. */
    openNow(first: Parameters<typeof real.openNow>[0]) {
      const store = real.openNow(first);
      let left = false;
      type Jobs = NonNullable<ReturnType<typeof store.get>['page']>['jobs'];
      const named = (jobs: Jobs): Jobs => new Map([...jobs].map(([id, job]) => [id, job.receipt ? { ...job, receipt: { ...job.receipt, ...names.get(id) } } : job]));
      const set: typeof store.set = (change) => store.set({ ...change, ...(change.page && { page: { ...change.page, jobs: named(change.page.jobs) } }), ...(change.answers && { answers: named(change.answers) }) });
      return { ...store, set: (change: Parameters<typeof set>[0]) => { if (!left) set(change); }, leave() { left = true; return { ...store, set }; } };
    },
  };
});

const SAYS = { asked: 'open', accepted: 'open', proven: 'done', refused: 'no', unknown: 'unknown' } as const;
const words = { t: (key: string) => `<${key}>`, say: (key: string) => `<${key}>` } as unknown as Parameters<typeof wishSaid>[3];
/** The same functions as the page, without the drawing. */
const show: Show = (now, line) => {
  let q: Question | undefined;
  let preview: Parameters<ReturnType<typeof line>['undo']>[0] | undefined;
  const quiet = (what: Promise<unknown>) => void what.catch(() => undefined);
  return {
    ask(kind, at) {
      preview = undefined;
      const rev = copiesOf(now()).find((c) => c.jobId === at)?.rev;
      // A copy that is not in the list has no button.
      const own = q = kind === 'restore' && rev === undefined ? undefined : open(now(), kind, kind === 'cut' ? 'now' : kind === 'restore' ? String(rev) : '', kind === 'cut' ? undefined : at);
      if (own && kind === 'undo') quiet(line().previewUndo(at, undefined, own.shopId).then((p) => { if (q === own && p.expectedHead === own.head) { preview = p; own.target = p.gone[0]!.key; own.file = p.gone[0]!.file; } }));
    },
    changed() { if (q && stands(q, now()) === 'no') q = undefined; },
    ready: () => !!q && stands(q, now()) === 'yes' && (q.kind !== 'undo' || !!preview),
    yes() { const sent = q!; q = undefined; quiet(sent.kind === 'cut' ? line().cut(sent) : sent.kind === 'undo' ? line().undo(preview!, sent) : line().restore(sent)); },
    no() { q = undefined; },
    claims() {
      const { asks = [] } = now();
      const cut = asks.findLast((a) => a.q.kind === 'cut');
      const card = cutSaid(now(), form, words);
      return [
        ...asks.filter((a) => a.q.kind !== 'cut').map((a) => ({ kind: a.q.kind, id: a.id, says: SAYS[stateOf(a, now())] })),
        ...(cut ? [{ kind: 'cut' as const, id: cut.id, says: SAYS[stateOf(cut, now())], entry: card?.state === '<noEntry>' ? null : card?.name ? cut.q.jobId : undefined }] : []),
        ...(card?.state === '<inFile>' ? [{ kind: 'file' as const, says: 'done' as const, entry: cut!.q.jobId! }] : []),
      ];
    },
    text() {
      const all = maySee(now()) ? momentsOf(now(), form) : [];
      return JSON.stringify([all, all.length > 1 && compare(all, all.at(-1)!.rev - 1, all[0]!.rev, form), (now().asks ?? []).map((a) => wishSaid(a, now(), form, words)), cutSaid(now(), form, words)]);
    },
    again: (id) => quiet(line().lookAgain(id)),
  };
};

it('in no order does the page say what is not so', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const [from, to] = [Number(process.env.MODEL_FROM ?? 1), Number(process.env.MODEL_TO ?? 3000)];
  const wrong: string[] = [];
  const met = new Map<string, number>();
  for (let seed = from; seed <= to; seed++) wrong.push(...await run(seed, show, met));
  expect(wrong.slice(0, 20)).toEqual([]);
  // Each end was reached.
  expect([...met.keys()]).toEqual(expect.arrayContaining(['file done', ...['undo', 'restore', 'cut'].flatMap((kind) => ['done', 'no', 'unknown'].map((says) => `${kind} ${says}`))]));
}, 600000);
