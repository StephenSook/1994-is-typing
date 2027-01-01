import type { Field, Form, RecordRow, UndoPreview } from '@1994/contract';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { jobNumbers } from '../phone/jobs';
import type { Suggestions } from '../phone/paste';
import { initial } from '../phone/page';
import { UNKNOWN, type Mine, type Session } from '../session';
import type { Said } from '../words/use';
import { nameOf } from '../words';
import { checkAll, draftOf, EMPTY, isEmpty, originOf, ready, wordsOf, type Draft } from './entry';
import type { NoPreview } from './preview';
import { boxNow, jobOf, phasesOf, practising, settled, withAnswers, wordsBehind, type Line, type Now, type NowStore } from './now';
import type { ProgramNamed } from './programs';
import { fieldsFor, readerFor } from './reader';
import { parts } from './parts';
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
  unsent: string;
}

/** Everything the phone shows and does. The page around it only decides where the phone lies. */
export function usePhone({ store, now, session, line, practise, form, program, words, ...forgetting }: Options) {
  const [kept, setDraft] = useState<Draft>(EMPTY);
  /** A record of the shop is not in the practice book, so there its words can only be a new entry. When the copy cannot start, they are still what they were. */
  const inPlace = (was: Draft): Draft => (practising(store.get()) ? { ...was, row: undefined, shopId: undefined } : was);
  const draft = inPlace(kept);
  const [shown, setShown] = useState<string>();
  /** The box that needs the person, after a tap on Save. `n` changes with each tap, so the keyboard goes there again. */
  const [ask, setAsk] = useState<{ key?: string; same?: boolean; n: number }>({ n: 0 });
  const [trouble, setTrouble] = useState<'phoneFull' | 'practiceClosed' | 'didNotWork' | NoPreview['says']>();
  /** The shop was asked about this entry just now and still cannot tell. Only then may the same words go in under a new number, after a question. */
  const [twice, setTwice] = useState<string>();
  /** The words of an old entry are in the form, and they may be in the book already. The person is asked before they go again. */
  const [doubt, setDoubt] = useState(false);
  const [example, setExample] = useState<'before' | 'shown' | 'gone'>('before');
  const [numbers] = useState(() => jobNumbers());
  const turn = useRef(0);
  const foundAt = useRef<number>(undefined);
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
    // Somebody is in the answer already, or comes there. The keys of a screen reader do not reach the page, but the focus that they move does.
    const inPhone = (el: EventTarget | null) => !!(el as Element | null)?.closest?.('.ph');
    if (!over || inPhone(document.activeElement)) return;
    const back = setTimeout(() => setExample('gone'), EXAMPLE_STAYS);
    const stay = () => clearTimeout(back);
    const come = (e: FocusEvent) => { if (inPhone(e.target)) stay(); };
    window.addEventListener('pointerdown', stay, { once: true });
    window.addEventListener('keydown', stay, { once: true });
    window.addEventListener('focusin', come);
    return () => { stay(); window.removeEventListener('pointerdown', stay); window.removeEventListener('keydown', stay); window.removeEventListener('focusin', come); };
  }, [over]);

  const id = shown ?? (example === 'shown' ? sampleId ?? undefined : undefined);
  const entry = id ? now.mine.find((m) => m.id === id) : undefined;

  // The entry went away with its shop, in another tab. What stands in the form is something else and stays.
  if (shown && !entry) setShown(undefined);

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
        if (!left) setDraft((was) => reread(was, found, rev));
      }).catch(console.warn);
    return () => { left = true; };
  }, [rev, at, key, line, form]);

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
  const throwAway = (old: string) => import('./throwAway').then((m) => m.throwAway(session, old)).then(listed)
    .catch((error: unknown) => { console.error(error); setTrouble('didNotWork'); });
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
  const written = (change: (was: Draft) => Draft) => {
    // The question was about the words that stood there. Save asks again if it has to.
    setDoubt(false);
    // Somebody who empties the form can type the same words once more, so the form remembers which numbers they had. The entry they came from stays then.
    setDraft((was) => change(isEmpty(inPlace(was)) ? { ...EMPTY, kin: was.kin, heirs: was.heirs, cleared: !!was.kin, shopId: here() } : was));
  };
  /** The browser went to another shop under a form that is not empty, or words from before are now in a shop of other people. They go nowhere before the person says so. */
  const elsewhere = () => {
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
    setDraft(values);
    another();
  };

  const save = (sure = false) => {
    // Another tab can have gone to another shop since the page was drawn. Then it is drawn again, with the question.
    if (elsewhere()) return setAsk((was) => ({ n: was.n + 1 }));
    const next = ready(draft, form, fields, checks, numbers.save(), program.fixed);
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
    forgotten: forgetting.forgotten, unsent: forgetting.unsent,
    forget: () => forgetting.forget().catch((error: unknown) => { console.error(error); setTrouble('didNotWork'); }),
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
    moveHere: () => setDraft(({ row: _, ...was }) => ({ ...was, shopId: here() })),
    useExample: () => void import('../phone/view/later').then(({ exampleFor }) => setDraft((was) => (isEmpty(inPlace(was)) ? { shopId: here(), values: exampleFor(form, fields, ++turn.current, reader), unsure: [] } : was))),
    another,
    /** Opens one entry of this phone again, with its answer. */
    show: (jobId: string) => { setShown(jobId); setMoves((n) => n + 1); const old = now.mine.find((m) => m.id === jobId); if (old?.tried && !old.taken && !now.failed.has(jobId) && !shopEnded(now, old)) void run((l) => l.ask(jobId)); },
    /** Its shop has ended: the same words as a new entry, for the shop that is here now or comes next. The person looks and taps Save. */
    ended,
    intoNewShop() {
      if (!entry) return;
      if (now.link === 'ended') void run(async (l) => l.again());
      // The next shop is not known yet, or it is this one.
      fresh({ ...originOf(entry), values: wordsOf(entry), unsure: [], shopId: now.link === 'ended' ? undefined : here(), from: entry.id });
    },
    /** No shop has it, and nothing will type it in any more. So the person may throw it away, and only the person. */
    throwAway: entry && !entry.sample && !practising(now) && (status?.key === 'dropped' || (ended && status?.key === 'unknown')) ? () => throwAway(entry.id) : undefined,
    /** An entry that no shop has is a form again, so its words are not lost. The person looks and taps Save. */
    practise(newBook?: boolean) {
      if (entry && !entry.sample && !['saved', 'undone'].includes(jobOf(now, entry.id)?.state ?? '')) fresh({ ...originOf(entry), ...(ended ? { values: wordsOf(entry), unsure: [], from: entry.id } : draftOf(entry)) });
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
      post({ ...entry, ...origin, id: numbers.start('add_another'), of: undefined, taken: undefined, tried: undefined, refused: undefined, noted: undefined, sample: undefined }, parts.twice!.mayBeIn(store.get(), session, origin));
    },
    /** Asks what became of it. The number stays, so it can never go in twice. */
    askAgain: () => entry && void run((l) => l.ask(entry.id)),
    keepMine: () => entry && void run((l) => l.keepMine(entry)).then((next) => { if (next) setShown(next); }),
    note(noted: 'there' | 'missing') {
      if (!entry) return;
      setTwice(undefined);
      if (!session.remember({ ...entry, noted })) return setTrouble('phoneFull');
      store.set({ mine: session.list(store.get().shopId) });
      void run(async (l) => l.look());
    },
    /** Puts what a pasted message says into the boxes. */
    fill(found: Suggestions) {
      const filled = Object.entries(found.boxes).filter(([, box]) => box.value);
      written((was) => ({ ...was, values: { ...was.values, ...Object.fromEntries(filled.map(([key, box]) => [key, box.value])) }, unsure: filled.filter(([, box]) => box.confidence !== 'sure').map(([key]) => key) }));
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
export function statusOf(now: Now, id: string, words: Said, program: ProgramNamed) {
  const { t, status } = words;
  const job = jobOf(now, id);
  const page = now.page ?? withAnswers(initial(''), now.answers);
  const entry = now.mine.find((m) => m.id === id);
  const why = now.failed.get(id) ?? (entry?.refused ? 'refused' : undefined);
  const ended = !!entry && shopEnded(now, entry);
  const went = !!(entry?.tried || entry?.taken);
  // Only an entry that never left this phone waits on it.
  const waiting = entry && !went ? Math.max(1, now.waiting) : 0;
  const said = status(page, id, { ...now.phone, waiting, storedJobId: now.stored?.has(id) ? id : undefined, words: wordsBehind(now, id) }, program);
  if (entry?.gone && !job && !ended) return { ...said, key: 'unsure' as const, title: t('unsure'), more: t('unsureHint') };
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
  // It left this phone and no answer is here. Its shop is being asked, or will be as soon as there is a line.
  if (!job && went && said.key !== 'old_app' && (!entry?.taken || said.key === 'idle')) return { ...said, key: 'refreshing' as const, title: t(entry?.taken ? 'refreshing' : 'sentNoAnswer'), more: now.phone.offline ? t('offline') : now.link === 'lost' ? t('lostLine') : undefined };
  const closed = { off: t('notConnected'), busy: t('full'), closed: t('off'), lost: t('lostLine') }[now.link as 'off'];
  if (said.key === 'waiting_on_phone' && closed && !now.phone.offline) return { ...said, more: closed };
  if (said.key === 'machine_wait' && now.link === 'closed') return { ...said, title: t('off'), more: t('safe') };
  return said;
}
export type StatusSaid = ReturnType<typeof statusOf>;

export const fieldOf = (fields: readonly Field[], key: string) => fields.find((f) => f.key === key);
