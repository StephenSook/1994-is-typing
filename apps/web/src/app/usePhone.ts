import type { Field, Form, RecordRow, UndoPreview } from '@1994/contract';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { jobNumbers } from '../phone/jobs';
import type { Suggestions } from '../phone/paste';
import { isFor } from '../phone/says';
import { initial } from '../phone/store';
import { UNKNOWN, type Mine, type Session } from '../session';
import type { Said } from '../words/use';
import { nameOf } from '../words';
import { checkAll, draftOf, EMPTY, isEmpty, ready, wordsOf, type Draft } from './entry';
import { exampleFor } from './example';
import { boxNow, jobOf, phasesOf, practising, settled, withAnswers, type Line, type Now, type NowStore } from './now';
import type { ProgramNamed } from './programs';
import { fieldsFor, readerFor } from './reader';
import { shopEnded } from './whichShop';

/** How long the finished example stays before the empty form comes back by itself. */
const EXAMPLE_STAYS = 6000;

interface Options {
  store: NowStore; now: Now; form: Form; program: ProgramNamed; words: Said;
  /** Keeps the entries of the shop in the cloud, or those of the practice copy. */
  session: Session;
  line: () => Promise<Line>;
  /** Starts the copy in this browser. */
  practise: (newBook?: boolean) => void;
  /** This visit began with "Forget everything". */
  forgotten: boolean;
  forget: () => Promise<void>;
  unsent: number;
}

/** Everything the phone shows and does. The page around it only decides where the phone lies. */
export function usePhone({ store, now, session, line, practise, form, program, words, ...forgetting }: Options) {
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [shown, setShown] = useState<string>();
  /** The box that needs the person, after a tap on Save. `n` changes with each tap, so the keyboard goes there again. */
  const [ask, setAsk] = useState<{ key?: string; same?: boolean; n: number }>({ n: 0 });
  const [trouble, setTrouble] = useState<'full' | 'failed'>();
  const [example, setExample] = useState<'before' | 'shown' | 'gone'>('before');
  const [numbers] = useState(() => jobNumbers());
  const turn = useRef(0);
  const from = useRef<string>(undefined);
  const { t, lang } = words;
  /** Counts each time the person goes on to something else, so the keyboard can go there too. */
  const [moves, setMoves] = useState(0);

  const reader = useMemo(() => readerFor(lang), [lang]);
  const fields = useMemo(() => fieldsFor(form, 'guest'), [form]);
  const checks = useMemo(() => checkAll(draft, form, fields, reader), [draft, form, fields, reader]);

  // The example goes in by itself. The phone shows it only while the person has not begun, and gives the empty form back.
  const sampleId = session.sample();
  const sampleJob = sampleId ? jobOf(now, sampleId) : undefined;
  const typing = !!sampleId && boxNow(now)?.jobId === sampleId;
  const begun = !!shown || !isEmpty(draft);
  if (example === 'before' && typing) setExample(begun ? 'gone' : 'shown');
  const over = example === 'shown' && settled(sampleJob);
  useEffect(() => {
    if (!over) return;
    const back = setTimeout(() => setExample('gone'), EXAMPLE_STAYS);
    const stay = () => clearTimeout(back);
    window.addEventListener('pointerdown', stay, { once: true });
    window.addEventListener('keydown', stay, { once: true });
    return () => { stay(); window.removeEventListener('pointerdown', stay); window.removeEventListener('keydown', stay); };
  }, [over]);

  const id = shown ?? (example === 'shown' ? sampleId ?? undefined : undefined);
  const entry = id ? now.mine.find((m) => m.id === id) : undefined;

  /** Runs something that needs the old computer. When it fails the page says so, once, in words. */
  const run = useCallback(async <T,>(work: (l: Line) => Promise<T>): Promise<T | undefined> => {
    setTrouble(undefined);
    try {
      return await work(await line());
    } catch (error) {
      console.error(error);
      setTrouble(error instanceof Error && error.name === 'QuotaExceededError' ? 'full' : 'failed');
      return undefined;
    }
  }, [line]);

  const known = !!entry && !!jobOf(now, entry.id);
  // The machine lists only the last jobs. One that fell out of its list is read from the database.
  const lost = entry?.taken && !known && now.shop && now.link !== 'opening' ? entry.id : undefined;
  useEffect(() => { if (lost) line().then((l) => l.read(lost)).catch((error: unknown) => console.warn(error)); }, [lost, line]);

  const status = entry && statusOf(now, entry.id, words, program);
  const ended = !!entry && shopEnded(now, entry);
  // The person reads now that it was not sent. So it may go away with its shop, once the person goes on.
  const seen = ended && !entry.seen && (status?.key === 'dropped' || status?.key === 'unknown') ? entry.id : undefined;
  useEffect(() => { if (seen) session.mark(seen, { seen: true }); }, [seen, session]);

  const post = (written: Mine) => {
    // A record that was opened knows its shop already. Everything else is for the shop that is here now.
    const next = { ...written, shopId: written.shopId ?? store.get().shopId ?? session.joined() ?? undefined };
    // First on this phone, then to the shop. So a phone that dies now has lost nothing. What it cannot keep goes nowhere.
    if (!session.wait(next) || !session.remember(next)) {
      session.sent(next.id);
      return setTrouble('full');
    }
    if (from.current) session.mark(from.current, { seen: true });
    from.current = undefined;
    session.dropSeen(next.shopId ?? session.shop()?.shopId ?? '');
    store.set({ mine: session.mine(), waiting: store.get().waiting + 1, phone: { ...store.get().phone, waiting: store.get().waiting + 1 } });
    setTrouble(undefined);
    setExample('gone');
    setShown(next.id);
    setMoves((n) => n + 1);
    if (store.get().link !== 'off') void run((l) => l.send(next));
  };

  /** `old` = these are the words of an entry of an ended shop. It stays until they are kept again. */
  const fresh = (values: Draft = EMPTY, old?: string) => {
    from.current = old;
    if (old) session.mark(old, { seen: undefined });
    numbers.start('add_another');
    setDraft(values);
    setShown(undefined);
    setMoves((n) => n + 1);
    setExample('gone');
    setTrouble(undefined);
    setAsk((was) => ({ n: was.n }));
  };

  return {
    form, fields, reader, program, old: nameOf(program), now,
    forgotten: forgetting.forgotten, unsent: forgetting.unsent,
    forget: () => forgetting.forget().catch((error: unknown) => { console.error(error); setTrouble('failed'); }),
    draft, checks, ask, trouble, entry, run, moves,
    sample: !!entry?.sample, practising: practising(now),
    status,
    job: entry && jobOf(now, entry.id),
    phases: phasesOf(now, entry?.id ?? ''),
    change(key: string, value: string) {
      setDraft((was) => ({ ...was, values: { ...was.values, [key]: value }, unsure: was.unsure.filter((k) => k !== key) }));
      setExample('gone');
      setAsk((was) => (was.key === key || was.same ? { n: was.n } : was));
    },
    save() {
      const next = ready(draft, form, fields, checks, numbers.save(), program.fixed);
      if ('entry' in next) return post(next.entry);
      setAsk((was) => ({ n: was.n + 1, ...('fix' in next ? { key: next.fix } : { same: true }) }));
    },
    useExample: () => setDraft({ values: exampleFor(form, fields, ++turn.current, reader), unsure: [] }),
    another: () => fresh(),
    /** Opens one entry of this phone again, with its answer. */
    show: (jobId: string) => { setShown(jobId); setMoves((n) => n + 1); if (!jobOf(now, jobId) && !now.mine.find((m) => m.id === jobId)?.taken) void run((l) => l.read(jobId)); },
    /** Its shop has ended: the same words as a new entry, for the shop that is here now or comes next. The person looks and taps Save. */
    ended,
    intoNewShop() {
      if (!entry) return;
      if (now.link === 'ended') void run(async (l) => l.again());
      fresh({ values: wordsOf(entry), unsure: [] }, entry.id);
    },
    /** An entry that no shop has is a form again, so its words are not lost. The person looks and taps Save. */
    practise(newBook?: boolean) {
      if (entry && !entry.sample && !['saved', 'undone'].includes(jobOf(now, entry.id)?.state ?? '')) fresh({ values: wordsOf(entry), unsure: [] }, ended ? entry.id : undefined);
      else if (entry) fresh();
      // A record of the shop is not in the practice book, so its words can only be a new entry there.
      else if (draft.row) fresh({ values: draft.values, unsure: [] });
      else setMoves((n) => n + 1);
      practise(newBook);
    },
    changeIt: () => entry && fresh(draftOf(entry)),
    tryAgain() {
      if (!entry) return;
      // The practice book itself knows what it has under this number, so there the same one is tried again. A shop needs a new number.
      if (practising(now)) return void run((l) => l.send(entry));
      numbers.start('add_another');
      post({ ...entry, id: numbers.save(), taken: undefined, tried: undefined, seen: undefined, noted: undefined, sample: undefined });
    },
    /** Asks what became of it. The number stays, so it can never go in twice. */
    askAgain: () => entry && void run((l) => l.ask(entry.id)),
    keepMine: () => entry && void run((l) => l.keepMine(entry)).then((next) => { if (next) setShown(next); }),
    note(noted: 'there' | 'missing') {
      if (!entry) return;
      if (!session.remember({ ...entry, noted })) return setTrouble('full');
      store.set({ mine: session.mine() });
      void run(async (l) => l.look());
    },
    /** Puts what a pasted message says into the boxes. */
    fill(found: Suggestions) {
      const filled = Object.entries(found.boxes).filter(([, box]) => box.value);
      setDraft((was) => ({ ...was, values: { ...was.values, ...Object.fromEntries(filled.map(([key, box]) => [key, box.value])) }, unsure: filled.filter(([, box]) => box.confidence !== 'sure').map(([key]) => key) }));
      setExample('gone');
    },
    find: (query: string) => run((l) => l.find(form.id, query)),
    open: (row: RecordRow) => fresh({ values: { ...row.values }, row, shopId: now.shopId, unsure: [] }),
    previewUndo: (jobId: string) => run((l) => l.previewUndo(jobId)),
    undo: (preview: UndoPreview) => run((l) => l.undo(preview)),
    again: () => void run(async (l) => l.again()),
    t,
  };
}
export type PhoneModel = ReturnType<typeof usePhone>;

/** What the phone says about one entry. Only the store and the database's own answers decide it. */
export function statusOf(now: Now, id: string, words: Said, program: ProgramNamed) {
  const { t, status } = words;
  const page = withAnswers(now.page ?? initial(''), now.answers);
  const job = jobOf(now, id);
  const said = status(page, id, { ...now.phone, storedJobId: now.stored?.has(id) ? id : undefined }, program);
  const entry = now.mine.find((m) => m.id === id);
  const ended = !!entry && shopEnded(now, entry);
  const why = now.failed.get(id);
  if (!settled(job) && (why !== undefined || ended)) {
    // It went out and no answer came, so the shop can have it. That is not the same as "not typed".
    if (why === UNKNOWN || (why === undefined && (entry?.tried || entry?.taken))) return { ...said, key: 'unknown' as const, title: t('unsure'), more: ended ? t(entry.left ? 'entryLeft' : 'droppedHint') : undefined };
    return { ...said, key: 'dropped' as const, title: t('dropped'), more: ended ? t(entry.left ? 'entryLeft' : 'droppedHint') : undefined };
  }
  // A number whose words are others is the number of another entry.
  if (job?.state === 'saved' && job.receipt && entry && !isFor(job.receipt, entry.send)) return { ...said, key: 'unsure' as const, line: undefined, title: t('unsure'), more: t('unsureHint') };
  if (practising(now)) {
    if (job) return said;
    if (now.practice === 'full' || now.practice === 'closed') return { ...said, key: 'set_aside' as const, title: t('set_aside'), more: t(now.practice === 'full' ? 'practiceNoRoom' : 'practiceClosed') };
    return { ...said, key: 'machine_starting' as const, title: t('practiceStarting'), more: t('waits') };
  }
  const closed = { off: t('notConnected'), busy: t('full'), closed: t('off'), lost: t('lostLine') }[now.link as 'off'];
  if (said.key === 'waiting_on_phone' && closed && !now.phone.offline) return { ...said, more: closed };
  if (said.key === 'machine_wait' && now.link === 'closed') return { ...said, title: t('off'), more: t('safe') };
  return said;
}
export type StatusSaid = ReturnType<typeof statusOf>;

export const fieldOf = (fields: readonly Field[], key: string) => fields.find((f) => f.key === key);
