import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { atRest, boxNow, openNow, over } from '../../app/now';
import { alone } from '../../app/oneTab';
import { openPracticeLine } from '../../app/practiceLine';
import { inWords } from '../../app/programs';
import { customer, sccv } from '../../app/programs/sccv';
import { useLine, type Practise } from '../../app/useLine';
import { usePhone } from '../../app/usePhone';
import { OldGlass } from '../../desk/OldGlass';
import { useSize } from '../../desk/useSize';
import { PhoneView } from '../../phone/view/PhoneView';
import { BOXES } from '../../local/sccv';
import { openSession, type Store } from '../../session';
import { useWords } from '../../words/use';
import { Counters } from './Counters';
import { countIn } from './count';
import type { HandEnd } from './hand';
import { openOwnPractice, type Shop } from './shop';
import type { Wish } from './steps';
import type { Words } from './words';

/** What the phone writes down here is gone with this page, so nothing of it comes near the person's own entries. */
function forgetful(): Store {
  const all = new Map<string, string>();
  return { getItem: (n) => all.get(n) ?? null, setItem: (n, v) => void all.set(n, v), removeItem: (n) => void all.delete(n), key: (n) => [...all.keys()][n] ?? null, get length() { return all.size; } };
}

interface Props { shop: Shop; wish: Wish; words: Words; onEnd: (end: HandEnd) => void; onBroken: (why: string) => void }

/** The same phone as on the first page, with the practice copy behind it, over a book of its own. */
export function FormSide({ shop, wish, words: { t }, onEnd, onBroken }: Props) {
  const words = useWords();
  const [session] = useState(() => { const store = forgetful(); return openSession(() => store); });
  const [store] = useState(() => openNow(atRest(false, [], 0)));
  const now = useSyncExternalStore(store.subscribe, store.get);
  const [typed] = useState(() => new Date());
  const practise = useCallback<Practise>((options) => openPracticeLine({ ...options, newBook: false, open: (o) => openOwnPractice(shop, o) }), [shop]);
  const { line, start, leave } = useLine(null, practise, session, store, customer, alone);
  const own = useMemo(() => session.practice(), [session]);
  const form = useMemo(() => inWords(now.form ?? customer, words.t), [now.form, words]);
  const phone = usePhone({ store, now, session: own, line, practise: start, form, program: sccv, words, forgotten: false, forget: () => Promise.resolve(), entries: () => session.entries() });
  const [width] = useSize();
  const place = useRef<HTMLDivElement>(null);
  const count = useRef<ReturnType<typeof countIn>>(undefined);
  const clock = useRef<{ begun?: number; saved?: number; away: boolean; ended: boolean }>({ away: false, ended: false });
  const tell = useRef({ onEnd, onBroken });
  useEffect(() => { tell.current = { onEnd, onBroken }; });

  useEffect(() => { start(); return leave; }, [start, leave]);
  const { practice } = now;
  const open = practice === 'open';
  useEffect(() => { if (practice && practice !== 'starting' && practice !== 'open' && !clock.current.ended) { clock.current.ended = true; tell.current.onBroken(practice); } }, [practice]);

  // It counts while the form is open. What happens after Save is the work of the machine.
  useEffect(() => {
    const el = place.current;
    if (!open || !el) return;
    const counter = count.current = countIn(el, wish, (at) => { clock.current.begun ??= at; });
    const saves = (e: Event) => { clock.current.saved = e.timeStamp; };
    const away = () => { if (document.visibilityState === 'hidden' && clock.current.begun !== undefined) clock.current.away = true; };
    el.addEventListener('submit', saves, true);
    document.addEventListener('visibilitychange', away);
    el.querySelector<HTMLElement>('.ph-rows input')?.focus({ preventScroll: true });
    return () => { counter.stop(); el.removeEventListener('submit', saves, true); document.removeEventListener('visibilitychange', away); };
  }, [open, wish]);
  const id = phone.entry?.id;
  useEffect(() => { if (id) count.current?.stop(); }, [id]);

  const seconds = useCallback(() => { const { begun, saved } = clock.current; return begun === undefined ? 0 : ((id ? saved : undefined) ?? performance.now()) - begun; }, [id]);
  const finish = useCallback(async (stopped: boolean) => {
    if (clock.current.ended) return;
    clock.current.ended = true;
    const { begun = 0, away } = clock.current;
    const until = clock.current.begun === undefined ? 0 : (performance.now() - begun) / 1000;
    const files = await line().then((l) => l.files?.(), () => undefined);
    const { keys = 0, taps = 0, wrong = 0, helped = false } = count.current?.all ?? {};
    // The judge of the other side gets the program's files too, and here the book never left our hands.
    tell.current.onEnd({ counted: { seconds: seconds() / 1000, until, keys, taps, wrong, helped, away, stopped }, files: files && [...shop.program, ...files], typed });
  }, [line, seconds, shop, typed]);
  const ended = !!id && (over(now, id) || now.failed.has(id));
  useEffect(() => { if (ended) void finish(false); }, [ended, finish]);

  const wide = width >= 700;
  const screen = now.page?.screen ?? undefined;
  const typing = boxNow(now)?.key;
  const box = BOXES.find((b) => b.key === typing)?.at;
  return (
    <section className="vs-side" aria-label={t('form')}>
      {!open && <p className="vs-guide" role="status">{words.t('practiceStarting')}</p>}
      {open && <div className="vs-phone" ref={place} hidden={!!id}><PhoneView phone={phone} onLanguage={() => undefined} /></div>}
      {id && (
        <>
          <p className="vs-guide" role="status">{phone.status?.title}</p>
          <div className="vs-glass"><OldGlass label={words.t('windowProgram')} lang="pt-BR" picture={screen} box={box} quiet zoom={width >= 1560 ? 1.5 : 1} follow={wide ? null : { rows: 12, near: screen ? { row: screen.cursor[0], col: screen.cursor[1], length: 1 } : undefined }} /></div>
        </>
      )}
      <Counters words={t} seconds={() => seconds() / 1000} counted={() => count.current?.all ?? { keys: 0, wrong: 0 }} onStop={() => void finish(true)} />
    </section>
  );
}
