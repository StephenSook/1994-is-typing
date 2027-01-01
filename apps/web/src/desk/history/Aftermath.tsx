import { useState } from 'react';
import { ByteStrip } from '../../look/desktop/ByteStrip';
import { placesFor } from '../../look/room/camera';
import { useWords } from '../../words/use';
import { maySee } from '../../app/now';
import { isNow, type Story, type When } from '../power';
import { Sheet } from '../Sheet';
import type { DeskState } from '../types';
import type { Layout } from '../useSize';
import type { Key } from './words';
import { useSay } from './useSay';
import './history.css';

export const WHENS: Record<When, Key> = { now: 'now', typing: 'whileTyping', after_save_key: 'afterSave', before_copy: 'beforeCopy' };
const ENDS = { again: 'endAgain', kept: 'endKept', already: 'endAlready', later: 'endLater', nothing: 'noEntry' } as const;

/** The card stands below the buttons under the glass. In a low window, and above the form, there is no such place. */
const CARD = 236;
function hasPlace(layout: Layout): boolean {
  if (layout !== 'room') return layout === 'flat';
  const { tapes } = placesFor(window.innerWidth, window.innerHeight);
  return window.innerHeight - (tapes.y + tapes.height) >= CARD;
}

interface Props { story: Story; state: DeskState; layout: Layout; onClose: () => void }

/** What the page saw last before the power stopped, beside the shop's file. Afterwards also what really happened. */
export default function Aftermath({ story, state, layout, onClose }: Props) {
  const { t } = useWords();
  const say = useSay();
  const [open, setOpen] = useState(false);
  const { when } = state.now;
  if (story.at === 'asked') return when && when !== 'now' ? <p className="cut-armed on-picture" role="status">{say('armed', { when: say(WHENS[when]) })}</p> : null;
  const inside = <Inside story={story} state={state} say={say} />;
  // Without a place for the card it is one line, and a page after a tap.
  if (!hasPlace(layout)) {
    return (
      <>
        <div className={layout === 'phone' ? 'cut-line' : 'cut-line on-picture'}><button type="button" onClick={() => setOpen(true)}>{say('seen')}</button><button type="button" aria-label={t('buttonClose')} onClick={onClose} /></div>
        {open && <Sheet title={say('seen')} onClose={() => setOpen(false)}><div className="cut-in">{inside}</div></Sheet>}
      </>
    );
  }
  return (
    <section className="cut-card on-picture" aria-label={say('seen')}>
      <header><h2>{say('seen')}</h2><button type="button" onClick={onClose}>{t('buttonClose')}</button></header>
      <div className="cut-in">{inside}</div>
    </section>
  );
}

function Inside({ story, state: { form, now }, say }: { story: Story; state: DeskState; say: ReturnType<typeof useSay> }) {
  const { t } = useWords();
  const { seen, end } = story;
  const book = story.after ?? story.book;
  const label = (key: string) => form.fields.find((f) => f.key === key)?.label ?? key;
  const told = end && !(isNow(end) && (!now.page || now.page.needSnapshot)) ? (end in ENDS ? say(ENDS[end as keyof typeof ENDS]) : t(end as Exclude<typeof end, keyof typeof ENDS>)) : story.thrown ? say('thrown') : say('pending');
  return (
    <>
      <div className="cut-pair">
        {/* It can be longer than its place, and then the keyboard scrolls it. */}
        <div role="group" aria-label={say('seen')} tabIndex={0}>
          {!seen.job ? <p>{say('noEntry')}</p> : !seen.boxes.length ? <p>{maySee(now) && !seen.hidden ? say('noBoxes') : say('hidden')}</p> : (
            <table><tbody>{seen.boxes.map((b) => <tr key={b.key}><th scope="row">{label(b.key)}</th><td><bdi dir="ltr">{b.text}</bdi>{!b.whole && <i> {say('unfinished')}</i>}</td></tr>)}</tbody></table>
          )}
          {seen.bytes && seen.table && <ByteStrip bytes={seen.bytes} table={seen.table} />}
        </div>
        {book && <div><h3>{say('file')}</h3><p>{say('copy', { n: book.rev })}</p>{book.rows !== undefined && <p>{say('rows', { n: book.rows })}</p>}</div>}
      </div>
      {seen.job && <p className="cut-end" role="status">{told}</p>}
    </>
  );
}
