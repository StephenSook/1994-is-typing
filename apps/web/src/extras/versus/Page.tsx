import { useEffect, useRef, useState } from 'react';
import { handOver } from '../../app/download';
import { brand } from '../../words/brand';
import type { Key as SiteKey } from '../../words';
import { useWords } from '../../words/use';
import { CARDS, SERIES, turnAt, type Card, type Turn, type Way } from './cards';
import type { HandEnd } from './hand';
import { fileOf, nameOf, sideOf, type Run } from './run';
import type { Shop } from './shop';
import { nextTurn, open as openSide, type Runs } from './runs';
import type { Wish } from './steps';
import { Table } from './Table';
import type { Words } from './words';

type Work = typeof import('./work');
const LABELS: Record<string, SiteKey> = {
  name: 'fieldName', address: 'fieldAddress', city: 'fieldCity', postcode: 'fieldPostcode', state: 'fieldState', phone: 'fieldPhone',
  rg: 'fieldId', cic: 'fieldTax', birthday: 'fieldBirthday', group: 'fieldGroup',
};
const WHY: Partial<Record<string, SiteKey>> = { open_elsewhere: 'practiceElsewhere', full: 'practiceNoRoom', closed: 'practiceClosed' };

type Stage = { at: 'card' | 'loading' | 'between' | 'checking' | 'result' } | { at: Way };
interface Props { words: Words; /** The list of a whole series. Without it the page is for one visitor, and nothing is written down. */ runs?: Runs }

/** One card, twice: by hand into the old program, and from the form. Then one judge looks at both. */
export function Page({ words, runs }: Props) {
  const site = useWords();
  const { t } = words;
  const siteSay = site.t as (key: SiteKey) => string;
  // A page that was closed in the middle goes on from there: the same card, and the side that nobody has begun.
  const [begun] = useState(() => { const run = runs?.all().at(-1); return run && (openSide(run) || runs!.held()?.id === run.id) ? run : undefined; });
  const [run, setRun] = useState(begun);
  const [stage, setStage] = useState<Stage>({ at: begun ? (runs!.held() ? 'checking' : 'between') : 'card' });
  const [next, setNext] = useState<Turn | undefined>(() => (runs ? nextTurn(runs.all()) : turnAt(0)));
  /** Asked once, before the first card of a series. */
  const [knew, setKnew] = useState<boolean | undefined>(() => runs?.all()[0]?.knew);
  const [trouble, setTrouble] = useState<SiteKey>();
  const [open, setOpen] = useState<{ work: Work; shop: Shop; wish: Wish }>();
  const turn = run ?? next;
  const card = turn && CARDS[turn.card]!;
  const second = (run && openSide(run)) ?? 'form';
  const label = (key: string) => siteSay(LABELS[key]!);
  const head = useRef<HTMLHeadingElement>(null);
  // The button that was used goes away, so the keyboard goes to what came instead.
  useEffect(() => { if (stage.at === 'between' || stage.at === 'result') head.current?.focus(); }, [stage.at]);

  /** Written down at once. When the browser has no room for it, the page says so and keeps it for the file. */
  function keep(to: Run) {
    setRun(to);
    try { runs?.put(to); } catch (error) { console.warn(error); setTrouble('practiceNoRoom'); }
    return to;
  }
  async function opened(of: Card) {
    if (open) return open;
    const work = await import('./work');
    const shop = await work.openShop();
    const all = { work, shop, wish: work.wishFor(shop, of) };
    setOpen(all);
    return all;
  }
  async function begin() {
    setTrouble(undefined);
    setStage({ at: 'loading' });
    const before = run;
    try {
      await opened(card!);
      const now = new Date();
      const to: Run = before ?? { id: crypto.randomUUID(), day: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`, card: turn!.card, first: turn!.first, touch: matchMedia('(pointer: coarse)').matches, left: [], ...(runs && { knew }) };
      const way = openSide(to)!;
      // It is written down before the first key, so a side that somebody leaves in the middle stands in the list too, and nobody gets it again.
      const started = { ...to, left: [...to.left, way] };
      // Where there is no room to write it down, a side of a series does not begin: after a reload it would come again.
      try { runs?.put(started); } catch (error) { console.warn(error); setTrouble('practiceNoRoom'); setStage({ at: before ? 'between' : 'card' }); return; }
      setRun(started);
      setStage({ at: way });
    } catch (error) { console.warn(error); setTrouble('practiceBroken'); setStage({ at: before ? 'between' : 'card' }); }
  }
  /** It did not even open, so this side was not begun. */
  function broke(way: Way, why?: unknown) {
    const to = keep({ ...run!, left: run!.left.filter((w) => w !== way) });
    setTrouble(WHY[String(why)] ?? 'practiceBroken');
    setStage({ at: openSide(to) === to.first ? 'card' : 'between' });
  }
  async function judged(of: Run, way: Way, end: HandEnd) {
    setStage({ at: 'checking' });
    const { work, shop, wish } = await opened(CARDS[of.card]!);
    const verdict = await work.judge(shop, end.files, wish, end.typed, end.ended);
    const to = keep({ ...of, left: of.left.filter((w) => w !== way), [way]: sideOf(end.counted, verdict) });
    runs?.letGo();
    setStage({ at: openSide(to) ? 'between' : 'result' });
  }
  const fails = (error: unknown) => { console.warn(error); setTrouble('practiceBroken'); };
  function ended(way: Way, end: HandEnd) {
    // First what was measured, and then the judge. The second side waits for it, so the check takes no time from anybody.
    try { runs?.hold({ id: run!.id, way, end }); } catch (error) { console.warn(error); setTrouble('practiceNoRoom'); }
    judged(run!, way, end).catch(fails);
  }
  const resumed = useRef(false);
  useEffect(() => {
    const held = runs?.held();
    if (resumed.current || !begun || held?.id !== begun.id) return;
    resumed.current = true;
    judged(begun, held.way, held.end).catch(fails);
  });
  function another() {
    setRun(undefined);
    setOpen(undefined);
    setTrouble(undefined);
    setStage({ at: 'card' });
    if (runs) setNext(nextTurn(runs.all()));
  }
  const kept = runs?.all() ?? [];
  // This run as it is here, because the browser may have had no room for its end.
  const all = run ? [...kept.filter((r) => r.id !== run.id), run] : kept;
  const save = () => handOver(nameOf(all), fileOf(all));

  const { at } = stage;
  const working = at === 'hand' || at === 'form';
  const over = !turn;
  return (
    <div className="vs">
      <header className="vs-top">
        <a href="/" dir="ltr">{brand}</a>
        {words.draft && <small>{site.t('draft')}</small>}
      </header>
      <main data-at={at}>
        {working && <h1 className="vs-only-read">{t(at)}</h1>}
        {!working && (
          <div className="vs-intro">
            <h1 ref={head} tabIndex={-1}>{t(at === 'between' ? (second === 'form' ? 'toForm' : 'toHand') : 'title')}</h1>
            {at === 'card' && !over && <p>{t('lead')}</p>}
          </div>
        )}
        {at !== 'result' && card && <Paper card={card} label={label} about={runs ? t('card', { at: SERIES.findIndex((x) => x.card === turn.card) + 1, of: SERIES.length }) : t('invented')} />}
        {at === 'hand' && open && <open.work.HandSide shop={open.shop} wish={open.wish} words={words} label={label} onEnd={(end) => ended('hand', end)} onBroken={() => broke('hand')} />}
        {at === 'form' && open && <open.work.FormSide shop={open.shop} wish={open.wish} words={words} label={label} onEnd={(end) => ended('form', end)} onBroken={(why) => broke('form', why)} />}
        {at === 'result' && run && <Table run={run} words={words} label={label} />}
        {!working && (
          <div className="vs-acts">
            {trouble && <p className="vs-trouble" role="alert">{siteSay(trouble)}</p>}
            {at === 'card' && !over && runs && !all.length && (
              <fieldset className="vs-knew"><legend>{t('knew')}</legend>{([true, false] as const).map((is) => <label key={String(is)}><input type="radio" name="knew" checked={knew === is} onChange={() => setKnew(is)} />{t(is ? 'yes' : 'no')}</label>)}</fieldset>
            )}
            {at === 'card' && !over && <button type="button" className="vs-main" disabled={!!runs && knew === undefined} onClick={() => void begin()}>{t('start')}</button>}
            {at === 'loading' && <p role="status">{site.t('practiceStarting')}</p>}
            {at === 'between' && <button type="button" className="vs-main" onClick={() => void begin()}>{t('start')}</button>}
            {at === 'checking' && <p role="status">{t('checking')}</p>}
            {at === 'result' && <button type="button" className="vs-main" onClick={another}>{t(runs ? 'next' : 'again')}</button>}
            {(at === 'result' || (runs && (at === 'card' || at === 'between') && all.length > 0)) && <button type="button" className="vs-quiet" onClick={save}>{t('file')}</button>}
          </div>
        )}
        {(at === 'card' || at === 'between' || at === 'result') && <details className="vs-how"><summary>{t('how')}</summary><p>{t('rule')}</p><p>{t('starts')}</p></details>}
      </main>
    </div>
  );
}

/** The card that is typed. Its words belong to the old program's shop, so they never turn around. */
function Paper({ card, label, about }: { card: Card; label: (key: string) => string; about: string }) {
  return (
    <section className="vs-card">
      <p>{about}</p>
      <dl>{Object.entries(card).filter(([, value]) => value).map(([key, value]) => <div key={key}><dt>{label(key)}</dt><dd><bdi lang="pt-BR">{value}</bdi></dd></div>)}</dl>
    </section>
  );
}
