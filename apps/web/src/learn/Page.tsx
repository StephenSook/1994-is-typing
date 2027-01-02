import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import tried from 'virtual:tried';
import { brand, oldWords } from '../words';
import { FileView } from './FileView';
import { fly } from './fly';
import { given } from './given';
import { Glass } from './Glass';
import { Others } from './Others';
import { PhoneForm } from './PhoneForm';
import type { Session } from './session';
import type { State } from './state';
import type { Key, Words } from './words';

interface Props { session: Session; words: Words; draftWord?: string; /** a phone or a tablet: nothing runs here */ small: boolean }

/** In these parts of the work a copy without a changed box repeats what another copy did. */
const SAME = new Set(['same', 'pair', 'more', 'again']);

/** The one sentence that says what is true now. */
function sentence(s: State, { t }: Words): string {
  if (s.now === 'broke') return t('broke');
  if (s.now === 'ended') return t(s.verdict?.published ? 'learned' : 'notLearned');
  if (s.now === 'paused') return t('paused');
  return t((s.stage ?? 'loading') as Key);
}

export function Page({ session, words, draftWord, small }: Props) {
  const { t } = words;
  const s = useSyncExternalStore(session.subscribe, session.read);
  const [picked, pick] = useState<string>();
  const live = s.now === 'loading' || s.now === 'running' || s.now === 'paused';
  // After the run one finished box is open, so its evidence is in view. The longest word shows most.
  const longest = Object.values(s.found).toSorted((a, b) => b.word.length - a.word.length)[0]?.key;
  const open = picked ?? (live ? undefined : longest);
  const page = useRef<HTMLElement>(null);
  const [month, date, year] = given.day.split('-').map(Number) as [number, number, number];
  const day = new Intl.DateTimeFormat(words.lang, { dateStyle: 'long' }).format(new Date(year, month - 1, date));
  const keys = [...new Set([...given.yes.map((y) => y.key.replace('=', '')), ...given.answers.map((a) => a.answer)])];
  // The moment of this page: a word that came back flies from its old screen to its bytes in the file, and from there into the form.
  const shown = useRef(0);
  useEffect(() => {
    const all = Object.values(s.found);
    for (const { key, stored } of all.slice(shown.current)) fly(page.current!, session.lane.get(key), key, stored);
    shown.current = all.length;
  }, [s.found, session]);

  const [good, note] = [s.now === 'ended' && s.verdict?.published, s.lost !== undefined && live ? t('lost', { n: s.lost }) : ''];
  // Every test passed, and still nobody can say that the date or a file is right. So the page says that something is open.
  const unproven = s.undated || s.unread;
  return (
    <>
      <header className="top">
        <p><a href="/"><bdi dir="ltr">{brand}</bdi></a></p>
        {draftWord && <p className="draft">{draftWord}</p>}
      </header>
      <main ref={page} data-now={s.now} data-stage={s.stage}>
        <div className="intro">
          <h1>{t('title')}</h1>
          <p>{t('lead')}</p>
        </div>

        {small ? <p className="computer">{t('computer')}</p> : <>
        <div className="state">
          <p className="badge" data-good={(good && !unproven) || undefined}>{t(good ? (unproven ? 'unproven' : 'learned') : live ? 'rough' : 'notLearned')}</p>
          <button type="button" aria-disabled={s.now === 'loading' || undefined}
            onClick={() => { if (live) session.pause(s.now !== 'paused'); else { pick(undefined); shown.current = 0; session.start(); } }}>
            {t(!live ? 'rerun' : s.now === 'paused' ? 'goOn' : 'pause')}
          </button>
          <p className="now" role="status">{!good && sentence(s, words)} {s.now === 'ended' && s.undated && t('undated')} {s.unread && t('unread')} {note}</p>
        </div>

        <section className="desk" aria-label={t('practice')}>
          {live
            ? <ol className="copies" data-n={s.lanes.length}>{s.lanes.map((lane, i) => <Copy key={i} n={i} lane={lane} s={s} session={session} words={words} />)}</ol>
            : <Kept box={open} s={s} session={session} words={words} />}
          <p className="practice">{t('practice')}</p>
        </section>

        <FileView s={s} words={words} open={open} />
        <PhoneForm s={s} words={words} open={open} onPick={(key) => pick(picked === key ? undefined : key)} />
        </>}
        <section className="given">
          <h2>{t('person')}</h2>
          <dl>
            <div><dt>{t('givenStart')}</dt><dd>{given.lines.map((line) => <code dir="ltr" key={line}>{line}</code>)}</dd></div>
            <div><dt>{t('givenLetters')}</dt><dd><code dir="ltr">{given.table}</code> <code dir="ltr">{given.keyboard}</code> <code dir="ltr">{given.language}</code></dd></div>
            <div><dt>{t('givenKeys')}</dt><dd>{given.menu.map((key, i) => <kbd dir="ltr" key={i}>{key}</kbd>)}</dd></div>
            <div><dt>{t('givenDay')}</dt><dd>{day}</dd></div>
            <div><dt>{t('allowed')}</dt><dd>{keys.map((key) => <kbd dir="ltr" key={key}>{key}</kbd>)}</dd></div>
          </dl>
          <p>{t('allowedWhy')}</p>
        </section>
        <Others tried={tried} words={words} />
      </main>
    </>
  );
}

const [ROWS, KEPT] = matchMedia('(max-width: 47.99rem)').matches ? [4, 10] : [5, 12];

function Copy({ n, lane, s, session, words: { t } }: { n: number; lane: State['lanes'][number]; s: State; session: Session; words: Words }) {
  const look = useCallback((show: Parameters<Session['look']>[1]) => session.look(n, show), [session, n]);
  const { work } = lane;
  const box = s.boxes.find((b) => b.key === work?.box);
  return (
    <li className="copy" data-lane={n} data-idle={!work || undefined}>
      <Glass look={look} rows={ROWS} lit={!!box || work?.stage === 'walk'} />
      <p>
        <span className="sr">{t('copy', { n: n + 1 })}: </span>
        {box ? <><span {...oldWords('pt')}>{box.label}</span> <b dir="ltr">{work?.value || '\u2423'}</b></> : !work ? t('free') : SAME.has(work.stage) ? t('noChange') : '\u00a0'}
      </p>
    </li>
  );
}

/** After the run: the screen that one box was proven with. */
function Kept({ box, s, session, words: { t } }: { box?: string; s: State; session: Session; words: Words }) {
  const p = box === undefined ? undefined : session.kept.get(box);
  const look = useCallback((show: Parameters<Session['look']>[1]) => { if (p) show(p); return () => {}; }, [p]);
  const label = s.boxes.find((b) => b.key === box)?.label;
  return (
    <figure className="kept">
      <Glass look={look} rows={KEPT} lit />
      <figcaption>{p && label !== undefined && t('kept', { label })}</figcaption>
    </figure>
  );
}
