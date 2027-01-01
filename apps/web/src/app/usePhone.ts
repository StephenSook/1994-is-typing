import type { Field, Form } from '@1994/contract';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { jobNumbers } from '../phone/jobs';
import { initial, isOld } from '../phone/page';
import { UNKNOWN, type Mine, type Session, type Unsent } from '../session';
import type { Said } from '../words/use';
import { nameOf } from '../words';
import { readBy, withOrders } from './dates';
import { checkAll, EMPTY, isEmpty, onlyOwn, ready, type Draft } from './entry';
import type { Refused } from './preview';
import { boxNow, elsewhere, inEpoch, jobOf, LetGo, practising, savedBy, settled, told, unread, type Line, type Now, type NowStore } from './now';
import type { ProgramNamed } from './programs';
import { fieldsFor, readerFor } from './reader';
import { parts } from './parts';
import { shopEnded } from './whichShop';
import { OVER } from '../phone/says';
import { laterParts, useLater } from '../phone/view/useLater';
import { waitAfter } from '../phone/wait';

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
  unsent: () => Unsent;
  wordsAgain?: () => Promise<void>;
}

/** Everything the phone shows and does. The page around it only decides where the phone lies. */
export function usePhone({ store, now, session, line, practise, form, program, words, ...forgetting }: Options) {
  const [kept, setDraft] = useState<Draft>(EMPTY);
  const { t, lang } = words;
  const reader = useMemo(() => readerFor(lang), [lang]);
  const fields = useMemo(() => fieldsFor(form, 'guest'), [form]);
  /** A record of the shop is not in the practice book, so there its words can only be a new entry. When the copy does not start, they are still what they were. */
  const inPlace = (was: Draft): Draft => readBy(practising(store.get()) ? { ...asNew(was), shopId: undefined } : was, form, fields, reader);
  // The values of the shop went, so those in the form go too. What the person wrote stays.
  const [gone, setGone] = useState(now.gone);
  // The same when its record grew too large to be told: what stands here of it is not the present. It is read again below, and that answer has the words for it.
  const old = !!kept.row && kept.shopId === now.shopId && isOld(now.page, kept.row.key, kept.at);
  const own = gone === now.gone && !old ? kept : onlyOwn(kept, fields, reader);
  if (gone !== now.gone) setGone(now.gone);
  if (own !== kept) setDraft(own);
  const draft = inPlace(own);
  // The practice book is open, so the change of the real record is over. From here on the words belong to practice, also after it.
  if (now.practice === 'open' && practising(now) && own.row) setDraft({ ...draft, practice: true });
  const latest = useRef(draft);
  useEffect(() => { latest.current = draft; });
  const [shown, setShown] = useState<string>();
  /** The box that needs the person, after a tap on Save. `n` changes with each tap, so the keyboard goes there again. */
  const [ask, setAsk] = useState<{ key?: string; same?: boolean; n: number }>({ n: 0 });
  const [trouble, setTrouble] = useState<'phoneFull' | 'practiceClosed' | 'didNotWork' | Refused['says'] | undefined>(() => (session.full ? 'phoneFull' : session.lasting ? undefined : 'practiceClosed'));
  /** The shop was asked about this entry just now and still cannot tell. Only then may the same words go in under a new number, after a question. */
  const [twice, setTwice] = useState<string>();
  /** The words of an old entry are in the form, and they may be in the book already. The person is asked before they go again. */
  const [doubt, setDoubt] = useState(false);
  const [example, setExample] = useState<'before' | 'shown' | 'gone'>('before');
  const [numbers] = useState(() => jobNumbers());
  const turn = useRef(0);
  /** Counts each time the person goes on to something else, so the keyboard can go there too. */
  const [moves, setMoves] = useState(0);

  const later = useLater(moves);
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
    void laterParts().then(({ exampleLeaves }) => { if (!left) stop = exampleLeaves(hand.current, () => setExample('gone')); }, console.warn);
    return () => stop();
  }, [over]);

  const id = shown ?? (example === 'shown' ? sampleId ?? undefined : undefined);
  const entry = id ? now.mine.find((m) => m.id === id) : undefined;

  // The entry went away with its shop. What stands in the form is something else and stays.
  if (shown && !entry) setShown(undefined);

  const didNotWork = useCallback((error: unknown) => { console.error(error); setTrouble('didNotWork'); }, []);
  /** Runs something that needs the old computer. When it fails the page says so, once, in words. */
  const run = useCallback(async <T,>(work: (l: Line) => Promise<T>): Promise<T | undefined> => {
    setTrouble(undefined);
    const { epoch } = store.get();
    try {
      const open = await line();
      // What the person tapped on is gone by now.
      if (store.get().epoch !== epoch) throw new LetGo();
      return await inEpoch(store, () => work(open));
    } catch (error) {
      if (error instanceof LetGo) return undefined;
      console.error(error);
      // Some errors bring their own words.
      setTrouble((error as Partial<Refused>).says ?? (error instanceof Error && error.name === 'QuotaExceededError' ? 'phoneFull' : 'didNotWork'));
      return undefined;
    }
  }, [line, store]);

  // The book went on while a record of it is open, or only the words of the person are here. So that record is read again.
  const { row, at } = draft;
  const rev = row && draft.shopId === now.shopId && now.valuesShown && !now.page?.needSnapshot ? now.page?.headRev : undefined;
  const key = row?.key;
  const how = useMemo(() => ({ fields, reader, name: fields[0]!.key }), [fields, reader]);
  useEffect(() => {
    if (rev === undefined || rev === at) return;
    let left = false;
    void Promise.all([laterParts(), line().then((l) => l.find(form.id, key!))])
      .then(([{ reread }, rows]) => { if (!left) setDraft((was) => reread(was, rows.find((r) => r.key === key), rev, how)); }).catch((error: unknown) => { console.warn(error); const { says } = error as Partial<Refused>; if (says && !left) setTrouble(says); });
    return () => { left = true; };
  }, [rev, at, key, gone, line, form, how]);

  const known = !!entry && !!jobOf(now, entry.id) && !unread(now, entry.id);
  // Without a line this also keeps the values of the shop on the page, because each answer says that this person may see them.
  // The machine lists only the last jobs. One that fell out of its list is read from the database, and so is one of which its word was damaged.
  const lost = entry?.taken && (!known || !now.valuesShown) && now.shop && now.link !== 'opening' ? entry.id : undefined;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let left = false;
    let failures = 0;
    // A question that got no answer is asked again, or the page would say for ever that it is checking.
    const read = () => void line().then((l) => l.read(lost!)).catch((error: unknown) => { console.warn(error); if (!left) timer = setTimeout(read, waitAfter(failures++)); });
    if (lost) read();
    return () => { left = true; clearTimeout(timer); };
  }, [lost, line, gone]);

  const status = entry && statusOf(now, entry.id, words, program);
  const ended = !!entry && shopEnded(now, entry);

  const listed = () => { const { shopId } = store.get(); store.set({ mine: session.mine(), waiting: practising(store.get()) ? 0 : session.toGo(shopId) }); };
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
    numbers.another();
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
    numbers.another();
    setDraft({ ...values, practice: practising(store.get()) });
    another();
  };

  const save = (sure = false) => {
    if (elsewhere()) return setAsk((was) => ({ n: was.n + 1 }));
    // The person has not seen what the shop has in this record now. The page says so above this button.
    if (draft.bare || draft.newer) return setAsk((was) => ({ n: was.n + 1 }));
    const next = ready(draft, form, fields, checks, numbers.save(), reader);
    setDoubt(false);
    const { twice } = parts;
    if ('entry' in next && draft.kin && !twice) {
      // It is not known yet whether these words are in already, so they stay in the form.
      void laterParts().catch(console.warn);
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

  // The buttons for these come with the same later parts, so nobody can tap one before it works.
  const more = later.parts?.afterEntry({
    store, now, session, form, draft, entry, ended, key: status?.key, twice, numbers, here, run, fresh, post, throwAway, setTwice, setTrouble, written, another, practise, goOn: () => setMoves((n) => n + 1),
    noExample: () => setExample('gone'),
  });

  return {
    ...(more ?? {} as NonNullable<typeof more>), later,
    form, fields, reader, program, old: nameOf(program), now,
    wordsAgain: forgetting.wordsAgain, didNotWork,
    /** Asked right before the page is loaded anew. */
    nothingWritten: () => isEmpty(latest.current),
    forgotten: forgetting.forgotten, unsent: forgetting.unsent,
    forget: () => forgetting.forget().catch(didNotWork),
    draft, checks, ask, trouble, entry, run, moves, elsewhere: elsewhere(), twice: !!entry && twice === entry.id,
    sample: !!entry?.sample, practising: practising(now),
    status,
    job: entry && jobOf(now, entry.id),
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
    moveHere: () => setDraft((was) => ({ ...asNew(inPlace(was)), practice: false, shopId: here() })),
    /** What the shop has in this record now, with the words of the person in it. */
    openAgain: () => { if (draft.newer) { const { newer, at } = draft; setDraft((was) => later.parts!.openAgain(was, newer, at!, how)); } },
    useExample: () => void laterParts().then(({ exampleFor }) => setDraft((was) => (isEmpty(inPlace(was)) ? withOrders(EMPTY, { shopId: here(), values: exampleFor(form, fields, ++turn.current, reader), unsure: [], practice: practising(store.get()) }, fields, reader, true) : was))).catch(didNotWork),
    another,
    /** Opens one entry of this phone again, with its answer. */
    show: (jobId: string) => { setShown(jobId); setMoves((n) => n + 1); const old = now.mine.find((m) => m.id === jobId); if (old?.tried && !old.taken && !now.failed.has(jobId) && !shopEnded(now, old)) void run((l) => l.ask(jobId)); },
    ended,
    /** Without the later parts there is no practice copy either, so then this only asks for them. */
    practise: (newBook?: boolean) => (more ? more.intoPractice(newBook) : practise(newBook)),
    again: () => void run(async (l) => l.again()),
    t,
  };
}
/** The same words as an entry of their own, for no record. */
const asNew = (was: Draft): Draft => ({ ...was, row: undefined, bare: undefined, clash: undefined, newer: undefined });
export type PhoneModel = ReturnType<typeof usePhone>;

/** The one word about an entry. The phone, its lists and the desk all ask here, so they can never say two things. Only the store and the database's own answers decide it. */
export function statusOf(now: Now, id: string, words: Said, program: ProgramNamed): Omit<ReturnType<Said['status']>, 'key'> & {
  key: ReturnType<Said['status']>['key'] | 'unknown' | 'dropped' | /** It was, when this phone heard of it last. */ 'saved_at' | 'undone_at'; /** When that was proven. */ at?: number; /** Saved or undone, and its receipt can no longer be shown. */ marked?: boolean;
  /** What is wrong with the connection, next to a result that it changes nothing about. */ link?: string;
} {
  const { t, status } = words;
  const job = jobOf(now, id);
  const entry = now.mine.find((m) => m.id === id);
  const failed = now.failed.get(id);
  // A question that failed takes nothing away from an entry that was proven. It is asked again.
  const why = failed === UNKNOWN && entry?.proven !== undefined ? undefined : failed ?? (entry?.refused ? 'refused' : undefined);
  const ended = !!entry && shopEnded(now, entry);
  const went = !!(entry?.tried || entry?.taken);
  // Only an entry that never left this phone waits on it.
  const waiting = entry && !went ? Math.max(1, now.waiting) : 0;
  const from = status(now.page && !elsewhere(now, entry) ? now.page : initial(''), id, { ...told(now), waiting }, program);
  // Who may not see the old screen cannot look there.
  const unsureHint = now.sees ? t('unsureHint') : t('unsureElse');
  const link = practising(now) ? undefined : now.phone.offline ? t('offline') : now.link === 'lost' ? t('lostLine') : undefined;
  const said = { ...from, ...(from.key === 'unsure' && { more: unsureHint }), ...(OVER.has(from.key) && { link }) };
  // It was proven while the shop was open. Now its receipt is gone, or this person may not see all of it, and it is saved all the same.
  // The same when it was taken back: then the undo has the proof.
  const silent = ended || (!!link && !job);
  const certain = (m?: Mine) => (m?.doubt ? undefined : m?.proven);
  const back = silent ? certain(entry?.kind === 'undo' ? entry : now.mine.find((m) => m.kind === 'undo' && m.of === id)) : undefined;
  const proven = back ?? certain(entry);
  // Without a line nobody knows if it is saved at this moment. So the words speak of the time of its proof, and without one they say nothing.
  if (from.key === 'saved' && link && proven === undefined) return { ...said, key: 'refreshing' as const, title: t('refreshing') };
  if (proven !== undefined && !practising(now) && (silent ? !job : from.key === 'saved' && (link || !savedBy(now, job)))) {
    const when = new Date(proven);
    const date = words.date(when, { dateStyle: 'medium' });
    const time = words.date(when, { timeStyle: 'short' });
    const gone = ended || !link ? { marked: true, more: t('noDetails') } : { marked: !savedBy(now, job), more: job && said.more };
    if (back !== undefined) return { ...said, ...gone, at: proven, key: 'undone_at' as const, title: t('undone'), link, more: [`${date}, ${time}`, gone.more].filter(Boolean).join('. ') };
    if (!silent && !link) return { ...said, ...gone, more: `${date}, ${time}. ${gone.more}` };
    return { ...said, ...gone, at: proven, key: 'saved_at' as const, title: when.toDateString() === new Date().toDateString() ? t('saved_at', { time }) : t('saved_on', { date, time }), link };
  }
  // A person at the keyboard runs in the same line too.
  if (job?.kind === 'desk' && from.key === 'typing') return { ...said, title: t(entry ? 'keyboardMine' : 'keyboard_taken'), more: undefined };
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
