import { useEffect, useRef, useState } from 'react';
import { handOver } from '../../app/download';
import { brand } from '../../words/brand';
import type { Key as SiteKey } from '../../words';
import { useWords } from '../../words/use';
import { CARDS, SERIES, turnAt, type Card, type Way } from './cards';
import type { HandEnd } from './hand';
import { fileOf, nameOf, type Run } from './run';
import type { Shop } from './shop';
import type { Runs } from './runs';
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
  const [stage, setStage] = useState<Stage>({ at: 'card' });
  const [n, setN] = useState(() => (runs ? runs.all().length + 1 : 0));
  const turn = turnAt(n);
  const [run, setRun] = useState<Run>();
  /** Asked once, before the first card of a series. */
  const [knew, setKnew] = useState<boolean | undefined>(() => runs?.all()[0]?.knew);
  const [trouble, setTrouble] = useState<SiteKey>();
  const [open, setOpen] = useState<{ work: Work; shop: Shop; wish: Wish }>();
  const ends = useRef<Partial<Record<Way, HandEnd>>>({});
  const second: Way = turn.first === 'hand' ? 'form' : 'hand';
  const card = CARDS[turn.card]!;
  const label = (key: string) => siteSay(LABELS[key]!);
  const head = useRef<HTMLHeadingElement>(null);
  // The button that was used goes away, so the keyboard goes to what came instead.
  useEffect(() => { if (stage.at === 'between' || stage.at === 'result') head.current?.focus(); }, [stage.at]);

  const broke = (why?: unknown) => { setTrouble(WHY[String(why)] ?? 'practiceBroken'); setStage({ at: Object.keys(ends.current).length ? 'between' : 'card' }); };
  async function begin() {
    setTrouble(undefined);
    setStage({ at: 'loading' });
    try {
      const work = await import('./work');
      const shop = await work.openShop();
      setOpen({ work, shop, wish: work.wishFor(shop, card) });
      const now = new Date();
      const started: Run = run && !run.hand && !run.form ? run : { id: crypto.randomUUID(), day: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`, card: turn.card, first: turn.first, touch: matchMedia('(pointer: coarse)').matches, ...(runs && { knew }) };
      // It is written down before the first key, so a run that somebody leaves in the middle stands in the list too.
      setRun(started);
      runs?.put(started);
      setStage({ at: turn.first });
    } catch (error) { console.warn(error); broke(); }
  }
  async function ended(way: Way, end: HandEnd) {
    ends.current[way] = end;
    if (way === turn.first) { setStage({ at: 'between' }); return; }
    setStage({ at: 'checking' });
    const { work, shop, wish } = open!;
    const done: Run = { ...run! };
    // Only now, when nobody types any more, so the check takes no time from either side.
    for (const side of [turn.first, second]) {
      const { counted, files, typed, ended: late } = ends.current[side]!;
      done[side] = { ...counted, ...(await work.judge(shop, files, wish, typed, late)) };
    }
    setRun(done);
    runs?.put(done);
    setStage({ at: 'result' });
  }
  function another() {
    ends.current = {};
    setRun(undefined);
    setStage({ at: 'card' });
    if (runs) setN(runs.all().length + 1);
  }
  const all = runs?.all() ?? (run ? [run] : []);
  const save = () => handOver(nameOf(all), fileOf(all));

  const { at } = stage;
  const working = at === 'hand' || at === 'form';
  const over = !!runs && n > SERIES.length;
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
        {at !== 'result' && !over && <Paper card={card} label={label} about={runs ? t('card', { at: n, of: SERIES.length }) : t('invented')} />}
        {at === 'hand' && open && <open.work.HandSide shop={open.shop} wish={open.wish} words={words} label={label} onEnd={(end) => void ended('hand', end)} onBroken={() => broke()} />}
        {at === 'form' && open && <open.work.FormSide shop={open.shop} wish={open.wish} words={words} label={label} onEnd={(end) => void ended('form', end)} onBroken={broke} />}
        {at === 'result' && run && <Table run={run} words={words} label={label} />}
        {!working && (
          <div className="vs-acts">
            {trouble && <p className="vs-trouble" role="alert">{siteSay(trouble)}</p>}
            {at === 'card' && !over && runs && !all.length && (
              <fieldset className="vs-knew"><legend>{t('knew')}</legend>{([true, false] as const).map((is) => <label key={String(is)}><input type="radio" name="knew" checked={knew === is} onChange={() => setKnew(is)} />{t(is ? 'yes' : 'no')}</label>)}</fieldset>
            )}
            {at === 'card' && !over && <button type="button" className="vs-main" disabled={!!runs && knew === undefined} onClick={() => void begin()}>{t('start')}</button>}
            {at === 'loading' && <p role="status">{site.t('practiceStarting')}</p>}
            {at === 'between' && <button type="button" className="vs-main" onClick={() => { setTrouble(undefined); setStage({ at: second }); }}>{t('start')}</button>}
            {at === 'checking' && <p role="status">{t('checking')}</p>}
            {at === 'result' && <button type="button" className="vs-main" onClick={another}>{t(runs ? 'next' : 'again')}</button>}
            {(at === 'result' || (runs && at === 'card' && all.length > 0)) && <button type="button" className="vs-quiet" onClick={save}>{t('file')}</button>}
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
