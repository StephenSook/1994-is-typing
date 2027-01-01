import type { Field, Form, RecordRow, UndoPreview, Vals } from '@1994/contract';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { jobNumbers } from '../phone/jobs';
import { initial } from '../phone/page';
import { UNKNOWN, type Mine, type Session } from '../session';
import type { Said } from '../words/use';
import { nameOf } from '../words';
import { readBy, withOrders } from './dates';
import { checkAll, draftOf, EMPTY, isEmpty, originOf, ready, wordsOf, type Draft } from './entry';
import type { NoPreview } from './preview';
import { boxNow, jobOf, phasesOf, practising, settled, withAnswers, wordsBehind, type Line, type Now, type NowStore } from './now';
import type { ProgramNamed } from './programs';
import { fieldsFor, readerFor } from './reader';
import { parts } from './parts';
import { shopEnded } from './whichShop';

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
  unsent: string;
  wordsAgain?: () => Promise<void>;
}

/** Everything the phone shows and does. The page around it only decides where the phone lies. */
export function usePhone({ store, now, session, line, practise, form, program, words, ...forgetting }: Options) {
  const [kept, setDraft] = useState<Draft>(EMPTY);
  const { t, lang } = words;
  const reader = useMemo(() => readerFor(lang), [lang]);
  const fields = useMemo(() => fieldsFor(form, 'guest'), [form]);
  /** A record of the shop is not in the practice book, so there its words can only be a new entry. When the copy does not start, they are still what they were. */
  const inPlace = (was: Draft): Draft => readBy(practising(store.get()) ? { ...was, row: undefined, shopId: undefined, clash: undefined, newer: undefined, seen: undefined } : was, form, fields, reader);
  const draft = inPlace(kept);
  // The practice book is open, so the change of the real record is over. From here on the words belong to practice, also after it.
  if (now.practice === 'open' && practising(now) && kept.row) setDraft({ ...draft, practice: true });
  const [shown, setShown] = useState<string>();
  /** The box that needs the person, after a tap on Save. `n` changes with each tap, so the keyboard goes there again. */
  const [ask, setAsk] = useState<{ key?: string; same?: boolean; n: number }>({ n: 0 });
  const [trouble, setTrouble] = useState<'phoneFull' | 'practiceClosed' | 'didNotWork' | NoPreview['says'] | undefined>(() => (session.full ? 'phoneFull' : undefined));
  /** The shop was asked about this entry just now and still cannot tell. Only then may the same words go in under a new number, after a question. */
  const [twice, setTwice] = useState<string>();
  /** The words of an old entry are in the form, and they may be in the book already. The person is asked before they go again. */
  const [doubt, setDoubt] = useState(false);
  const [example, setExample] = useState<'before' | 'shown' | 'gone'>('before');
  const [numbers] = useState(() => jobNumbers());
  const turn = useRef(0);
  const foundAt = useRef<number>(undefined);
  /** Counts each time the person goes on to something else, so the keyboard can go there too. */
  const [moves, setMoves] = useState(0);

  const checks = useMemo(() => checkAll(draft, form, fields, reader), [draft, form, fields, reader]);

  // The example goes in by itself. The phone shows it only while the person has not begun, and gives the empty form back.
  const sampleId = session.sample();
  const sampleJob = sampleId ? jobOf(now, sampleId) : undefined;
  const typing = !!sampleId && boxNow(now)?.jobId === sampleId;
  const begun = !!shown || !isEmpty(draft);
  if (example === 'before' && typing) setExample(begun ? 'gone' : 'shown');
  const over = example === 'shown' && settled(sampleJob);
  /** A hand was seen in this visit: a pointer, a touch or a wheel. Who only listens has none, and the example waits for them. */
  const hand = useRef(false);
  useEffect(() => {
    const saw = () => { hand.current = true; };
    const kinds = ['pointermove', 'pointerdown', 'wheel'];
    for (const kind of kinds) window.addEventListener(kind, saw, { once: true, passive: true });
    return () => { for (const kind of kinds) window.removeEventListener(kind, saw); };
  }, []);
  useEffect(() => {
    if (!over) return;
    let left = false;
    let stop = () => { left = true; };
    void import('../phone/view/later').then(({ exampleLeaves }) => { if (!left) stop = exampleLeaves(hand.current, () => setExample('gone')); }, console.warn);
    return () => stop();
  }, [over]);

  const id = shown ?? (example === 'shown' ? sampleId ?? undefined : undefined);
  const entry = id ? now.mine.find((m) => m.id === id) : undefined;

  // The entry went away with its shop, in another tab. What stands in the form is something else and stays.
  if (shown && !entry) setShown(undefined);

  const didNotWork = useCallback((error: unknown) => { console.error(error); setTrouble('didNotWork'); }, []);
  /** Runs something that needs the old computer. When it fails the page says so, once, in words. */
  const run = useCallback(async <T,>(work: (l: Line) => Promise<T>): Promise<T | undefined> => {
    setTrouble(undefined);
    try {
      return await work(await line());
    } catch (error) {
      console.error(error);
      // Some errors bring their own words.
      setTrouble((error as Partial<NoPreview>).says ?? (error instanceof Error && error.name === 'QuotaExceededError' ? 'phoneFull' : 'didNotWork'));
      return undefined;
    }
  }, [line]);

  // Another right to see: the open record is read again, so that it shows no more than this person may see.
  const [saw, setSaw] = useState(now.sees);
  if (saw !== now.sees) { setSaw(now.sees); setDraft((was) => (was.row ? { ...was, at: undefined } : was)); }

  // The book went on while a record of it is open. So that record is read again.
  const { row, at } = draft;
  const rev = row && draft.shopId === now.shopId && now.link === 'open' && !now.page?.needSnapshot ? now.page?.headRev : undefined;
  const key = row?.key;
  useEffect(() => {
    if (rev === undefined || rev === at) return;
    let left = false;
    void Promise.all([import('../phone/view/later'), line().then((l) => l.find(form.id, key!))])
      .then(([{ reread }, rows]) => {
        const found = rows.find((r) => r.key === key);
        if (!left) setDraft((was) => reread(was, found, rev, store.get().page?.jobs.values()));
      }).catch(console.warn);
    return () => { left = true; };
  }, [rev, at, key, line, form, store]);
  // The receipt that proves it can come a moment after the record.
  const jobs = draft.newer && now.page?.jobs;
  useEffect(() => {
    if (!jobs) return;
    let left = false;
    void import('../phone/view/later').then(({ reread }) => { if (!left) setDraft((was) => (was.newer ? reread(was, was.newer, was.at!, jobs.values()) : was)); }, console.warn);
    return () => { left = true; };
  }, [jobs]);

  const known = !!entry && !!jobOf(now, entry.id);
  // The machine lists only the last jobs. One that fell out of its list is read from the database.
  const lost = entry?.taken && !known && now.shop && now.link !== 'opening' ? entry.id : undefined;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let left = false;
    // A question that got no answer is asked again, or the page would say for ever that it is checking.
    const read = () => void line().then((l) => l.read(lost!)).catch((error: unknown) => { console.warn(error); if (!left) timer = setTimeout(read, 9000); });
    if (lost) read();
    return () => { left = true; clearTimeout(timer); };
  }, [lost, line]);

  const status = entry && statusOf(now, entry.id, words, program);
  const ended = !!entry && shopEnded(now, entry);

  const listed = () => { const { shopId } = store.get(); store.set({ mine: session.list(shopId), waiting: practising(store.get()) ? 0 : session.toGo(shopId) }); };
  const throwAway = (old: string) => import('./throwAway').then((m) => m.throwAway(session, old)).then(listed).catch(didNotWork);
  const here = () => store.get().shopId ?? session.joined() ?? undefined;
  /** `rest` = the other numbers that these words had, when they are taken up again. `form` = they come from the form, which is empty then. */
  const post = (written: Mine, rest?: string[], form?: Draft) => {
    // A record that was opened knows its shop already. Everything else is for the shop that is here now.
    const next = { ...written, shopId: written.shopId ?? here(), ...(rest && { heirs: [...rest, written.id] }) };
    // First on this phone, then to the shop. So a phone that dies now has lost nothing. What it cannot keep goes nowhere, and the form stays.
    // The list comes first: an entry that is only there is seen, and one that waits also goes.
    if ((rest && !parts.twice!.tellAll(session, next, next.heirs!)) || !session.remember(next) || !session.wait(next)) {
      session.drop(next.id);
      return setTrouble(session.lasting ? 'phoneFull' : 'practiceClosed');
    }
    if (form) setDraft(EMPTY);
    numbers.start('add_another');
    listed();
    // Its words are kept now under the new number.
    if (form?.from) void throwAway(form.from);
    setTrouble(undefined);
    setDoubt(false);
    setExample('gone');
    setShown(next.id);
    setMoves((n) => n + 1);
    if (store.get().link !== 'off') void run((l) => l.send(next));
  };

  /** What a person writes is for the shop that is on the page while they write. An empty form is for none. */
  const written = (change: (was: Draft) => Draft, all = false) => {
    // The question was about the words that stood there. Save asks again if it has to.
    setDoubt(false);
    // Somebody who empties the form can type the same words once more, so the form remembers which numbers they had. The entry they came from stays then.
    setDraft((raw) => {
      const was = inPlace(raw);
      const from = isEmpty(was) ? { ...EMPTY, kin: was.kin, heirs: was.heirs, cleared: !!was.kin, shopId: here() } : was;
      return { ...withOrders(from, change(from), fields, reader, all), practice: practising(store.get()) || (from === was && was.practice) };
    });
  };
  /** The browser went to another shop under a form that is not empty, or words from before are now in a shop of other people. They go nowhere before the person says so. */
  const elsewhere = () => {
    if (draft.practice && !practising(store.get())) return !entry && !isEmpty(draft);
    const at = !entry && !isEmpty(draft) && here();
    return !!at && draft.shopId !== at && (!!draft.shopId || session.joined() === at);
  };

  /** Back to the form, as it was left. Looking at an entry changes nothing in it. */
  const another = () => {
    setDoubt(false);
    setShown(undefined);
    setMoves((n) => n + 1);
    setExample('gone');
    setTrouble(undefined);
    setAsk((was) => ({ n: was.n }));
  };
  /** The person takes other words into the form. */
  const fresh = (values: Draft) => {
    numbers.start('add_another');
    setDraft({ ...values, practice: practising(store.get()) });
    another();
  };

  /** The record that the shop has under this number, with the words of the person when it is still the same one by name. */
  const anew = (was: Draft, found: RecordRow | undefined, shopId: string, at = 0) => {
    if (!found) throw Error('The record is gone');
    void import('../phone/view/later').then(({ openAgain }) => fresh({ ...openAgain(was, found, shopId, at, fields[0]!.key), kin: was.kin, heirs: was.heirs }), console.warn);
  };

  const save = (sure = false) => {
    // Another tab can have gone to another shop since the page was drawn. Then it is drawn again, with the question.
    if (elsewhere()) return setAsk((was) => ({ n: was.n + 1 }));
    // It is another record now, as far as anybody can tell. The page says so above this button.
    if (draft.row && draft.newer) return setAsk((was) => ({ n: was.n + 1 }));
    const next = ready(draft, form, fields, checks, numbers.save(), reader, program.fixed);
    setDoubt(false);
    const { twice } = parts;
    if ('entry' in next && draft.kin && !twice) {
      // It is not known yet whether these words are in already, so they stay in the form.
      void import('../phone/view/later').catch(console.warn);
      return setTrouble('didNotWork');
    }
    if ('entry' in next) {
      const { heirs } = draft;
      const kin = draft.kin && draft.cleared && twice!.isOther(session.mine(), draft, next.entry, fields[0]!.key) ? undefined : draft.kin;
      // The practice book knows nothing of the shop, so what may be in there is no question here.
      const ours = !practising(store.get()) || session.mine().some((e) => (e.kin ?? e.id) === kin);
      const rest = kin && ours ? twice!.mayBeIn(store.get(), session, { kin, heirs }).filter((id) => id !== next.entry.id) : undefined;
      if (!rest?.length || sure) return post({ ...next.entry, kin }, rest, draft);
      setDoubt(true);
    }
    setAsk((was) => ({ n: was.n + 1, ...('fix' in next ? { key: next.fix } : 'same' in next && { same: true }) }));
  };

  return {
    form, fields, reader, program, old: nameOf(program), now,
    wordsAgain: forgetting.wordsAgain, didNotWork,
    forgotten: forgetting.forgotten, unsent: forgetting.unsent,
    forget: () => forgetting.forget().catch(didNotWork),
    draft, checks, ask, trouble, entry, run, moves, elsewhere: elsewhere(), twice: !!entry && twice === entry.id,
    sample: !!entry?.sample, practising: practising(now),
    status,
    job: entry && jobOf(now, entry.id),
    phases: phasesOf(now, entry?.id ?? ''),
    change(key: string, value: string) {
      written((was) => ({ ...was, values: { ...was.values, [key]: value }, unsure: was.unsure.filter((k) => k !== key) }));
      setExample('gone');
      setAsk((was) => (was.key === key || was.same ? { n: was.n } : was));
    },
    save: () => save(),
    /** The person read that there may be two of it then, and wants it. */
    saveTwice: () => save(true),
    doubt: doubt && !entry,
    /** The same words for the shop that is here now. A record of the other shop is not here, so they are a new entry. */
    moveHere: () => setDraft((was) => ({ ...inPlace(was), row: undefined, clash: undefined, newer: undefined, seen: undefined, practice: false, shopId: here() })),
    /** Reads the record under this number once more, whoever it is, and the person goes on with that. */
    openAgain: () => void run(async (l) => { const { shopId, page } = store.get(); const { row } = draft; if (row && shopId && shopId === draft.shopId) anew(draft, (await l.find(form.id, row.key)).find((r) => r.key === row.key), shopId, page?.headRev); }),
    useExample: () => void import('../phone/view/later').then(({ exampleFor }) => setDraft((was) => (isEmpty(inPlace(was)) ? withOrders(EMPTY, { shopId: here(), values: exampleFor(form, fields, ++turn.current, reader), unsure: [], practice: practising(store.get()) }, fields, reader, true) : was))),
    another,
    /** Opens one entry of this phone again, with its answer. */
    show: (jobId: string) => { setShown(jobId); setMoves((n) => n + 1); const old = now.mine.find((m) => m.id === jobId); if (old?.tried && !old.taken && !now.failed.has(jobId) && !shopEnded(now, old)) void run((l) => l.ask(jobId)); },
    /** Its shop has ended: the same words as a new entry, for the shop that is here now or comes next. The person looks and taps Save. */
    ended,
    intoNewShop() {
      if (!entry) return;
      if (now.link === 'ended') void run(async (l) => l.again());
      // The next shop is not known yet, or it is this one.
      fresh({ ...originOf(entry), values: wordsOf(entry), orders: entry.orders, unsure: [], shopId: now.link === 'ended' ? undefined : here(), from: entry.id });
    },
    /** No shop has it, and nothing will type it in any more. So the person may throw it away, and only the person. */
    throwAway: entry && !entry.sample && !practising(now) && (status?.key === 'dropped' || (ended && status?.key === 'unknown')) ? () => throwAway(entry.id) : undefined,
    /** An entry that no shop has is a form again, so its words are not lost. The person looks and taps Save. */
    practise(newBook?: boolean) {
      if (entry && !entry.sample && !['saved', 'undone'].includes(jobOf(now, entry.id)?.state ?? '')) fresh({ ...originOf(entry), ...(ended ? { values: wordsOf(entry), orders: entry.orders, unsure: [], from: entry.id } : draftOf(entry)) });
      // Somebody who has nothing open and wrote nothing still gets the example.
      else if (entry || !isEmpty(draft)) another(); else setMoves((n) => n + 1);
      practise(newBook);
    },
    changeIt: () => entry && fresh({ shopId: here(), ...originOf(entry), ...draftOf(entry) }),
    /** Nobody could tell, or the shop gave up. It can be there all the same, so the shop is asked about the old number before anything else. */
    tryAgain() {
      if (!entry) return;
      // The practice book itself knows what it has under this number, so there the same one is tried again.
      void run(async (l) => { if (practising(now)) await l.send(entry); else if (await l.read(entry.id)) setTwice(entry.id); else await l.ask(entry.id); });
    },
    /** The person read that there can be two of it then, and wants it. Only here the same words get a new number. */
    sendTwice() {
      if (!entry || twice !== entry.id) return;
      setTwice(undefined);
      const origin = originOf(entry);
      post({ ...entry, ...origin, id: numbers.start('add_another'), of: undefined, taken: undefined, proven: undefined, tried: undefined, refused: undefined, noted: undefined, sample: undefined }, parts.twice!.mayBeIn(store.get(), session, origin));
    },
    /** Asks what became of it. The number stays, so it can never go in twice. */
    askAgain: () => entry && void run((l) => l.ask(entry.id)),
    keepMine: () => entry && void run((l) => l.keepMine(entry).catch((error: { row?: RecordRow }) => {
      // Somebody else has this number now. So the person sees the record first.
      if (!error.row || !entry.shopId || entry.shopId !== store.get().shopId) throw error;
      anew(draftOf(entry), error.row, entry.shopId, store.get().page?.headRev);
    })).then((next) => { if (next) setShown(next); }),
    note(noted: 'there' | 'missing') {
      if (!entry) return;
      setTwice(undefined);
      if (!session.remember({ ...entry, noted })) return setTrouble('phoneFull');
      store.set({ mine: session.list(store.get().shopId) });
      void run(async (l) => l.look());
    },
    /** Puts what a pasted message says into the boxes. */
    fill(values: Vals, unsure: string[]) {
      written((was) => ({ ...was, values: { ...was.values, ...values }, unsure }), true);
      setExample('gone');
    },
    /** The records that were found, with the shop they are in. */
    async find(query: string) {
      const { shopId, page } = store.get();
      foundAt.current = page?.headRev;
      const rows = await run((l) => l.find(form.id, query));
      return rows && shopId && { shopId, rows };
    },
    /** A record is only opened in its own shop. */
    open(row: RecordRow, shopId: string) { if (store.get().shopId === shopId) fresh({ values: { ...row.values }, row, shopId, at: foundAt.current, unsure: [] }); },
    /** Nothing, when there is none. Then the page has said why, or the person did not want to wait. */
    previewUndo: (jobId: string, signal?: AbortSignal) => run((l) => l.previewUndo(jobId, signal).catch((error): undefined => { if (!signal?.aborted) throw error; })),
    undo: (preview: UndoPreview) => run((l) => l.undo(preview)),
    again: () => void run(async (l) => l.again()),
    t,
  };
}
export type PhoneModel = ReturnType<typeof usePhone>;

/** What the phone says about one entry. Only the store and the database's own answers decide it. */
export function statusOf(now: Now, id: string, words: Said, program: ProgramNamed): Omit<ReturnType<Said['status']>, 'key'> & { key: ReturnType<Said['status']>['key'] | 'unknown' | 'dropped'; /** Saved, and its receipt can no longer be shown. */ marked?: boolean } {
  const { t, status } = words;
  const job = jobOf(now, id);
  const page = now.page ?? withAnswers(initial(''), now.answers);
  const entry = now.mine.find((m) => m.id === id);
  const failed = now.failed.get(id);
  // A question that failed takes nothing away from an entry that was proven. It is asked again.
  const why = failed === UNKNOWN && entry?.proven !== undefined ? undefined : failed ?? (entry?.refused ? 'refused' : undefined);
  const ended = !!entry && shopEnded(now, entry);
  const went = !!(entry?.tried || entry?.taken);
  // Only an entry that never left this phone waits on it.
  const waiting = entry && !went ? Math.max(1, now.waiting) : 0;
  const told = status(page, id, { ...now.phone, waiting, storedJobId: now.stored?.has(id) ? id : undefined, words: wordsBehind(now, id) }, program);
  // Who may not see the old screen cannot look there.
  const unsureHint = now.sees ? t('unsureHint') : t('unsureElse');
  const said = told.key === 'unsure' ? { ...told, more: unsureHint } : told;
  // It was proven while the shop was open. Now its receipt is gone, or this person may not see all of it, and it is saved all the same.
  if (entry?.proven !== undefined && !practising(now) && (ended ? !job : told.key === 'unsure' && job?.state === 'saved')) {
    return { ...said, key: 'saved' as const, title: t('saved'), marked: true, more: `${words.date(new Date(entry.proven), { dateStyle: 'medium', timeStyle: 'short' })}. ${t('noDetails')}` };
  }
  if (entry?.gone && !job && !ended) return { ...said, key: 'unsure' as const, title: t('unsure'), more: unsureHint };
  if (!settled(job) && (why !== undefined || ended)) {
    const more = ended ? t(entry.left ? 'entryLeft' : 'droppedHint') : undefined;
    // It went out and no answer came, so the shop can have it. That is not the same as "not typed".
    if (why === UNKNOWN || (why === undefined && went)) return { ...said, key: 'unknown' as const, title: t('unsure'), more };
    return { ...said, key: 'dropped' as const, title: t('dropped'), more };
  }
  if (practising(now)) {
    if (job) return said;
    if (now.practice === 'full' || now.practice === 'closed') return { ...said, key: 'set_aside' as const, title: t('set_aside'), more: t(now.practice === 'full' ? 'practiceNoRoom' : 'practiceClosed') };
    return { ...said, key: 'machine_starting' as const, title: t('practiceStarting'), more: t('waits') };
  }
  // It was on its way and no answer is here, so this phone cannot tell if it went out at all. Its shop is being asked, or will be as soon as there is a line.
  if (!job && went && said.key !== 'old_app' && (!entry?.taken || said.key === 'idle')) return { ...said, key: 'refreshing' as const, title: t(entry?.taken ? 'refreshing' : 'checkArrived'), more: now.phone.offline ? t('offline') : now.link === 'lost' ? t('lostLine') : undefined };
  const closed = { off: t('notConnected'), busy: t('full'), closed: t('off'), lost: t('lostLine') }[now.link as 'off'];
  if (said.key === 'waiting_on_phone' && closed && !now.phone.offline) return { ...said, more: closed };
  if (said.key === 'machine_wait' && now.link === 'closed') return { ...said, title: t('off'), more: t('safe') };
  return said;
}
export type StatusSaid = ReturnType<typeof statusOf>;

export const fieldOf = (fields: readonly Field[], key: string) => fields.find((f) => f.key === key);
