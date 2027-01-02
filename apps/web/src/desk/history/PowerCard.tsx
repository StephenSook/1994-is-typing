import { useState } from 'react';
import { placesFor } from '../../look/room/camera';
import { Careful } from '../../phone/view/Careful';
import { useWords } from '../../words/use';
import type { DeskState } from '../types';
import { useSeen } from '../useSeen';
import type { Layout } from '../useSize';
import { cutSaid } from './said';
import { useSay } from './useSay';
import './history.css';

/** The card stands below the buttons under the glass and the paper label below them. In a low window, and above the form, there is only place for one line. */
const CARD = 150;
function hasPlace(layout: Layout): boolean {
  if (layout !== 'room') return layout === 'flat';
  const { tapes } = placesFor(window.innerWidth, window.innerHeight);
  return window.innerHeight - (tapes.y + 2 * Math.max(44, tapes.height)) >= CARD;
}

/** What became of the entry that the last power cut was about. */
export default function PowerCard({ state: { now, form, act }, layout }: { state: DeskState; layout: Layout }) {
  const { t } = useWords();
  const say = useSay();
  const [closed, setClosed] = useState<string>();
  const ask = now.asks?.findLast((a) => a.q.kind === 'cut');
  // Only about an entry that somebody sees the shop is asked.
  useSeen(act, 'power', ask?.q.jobId === undefined || ask.id === closed ? [] : [ask.q.jobId]);
  const said = cutSaid(now, form, { t, say });
  if (!said || said.id === closed) return null;
  const { id, title, name, state, again } = said;
  const { lookAgain } = act;
  return (
    <section className={`${hasPlace(layout) ? 'cut-card' : 'cut-line'}${layout === 'phone' ? '' : ' on-picture'}`} aria-label={title}>
      <h2>{title}</h2>
      <p role="status">{name && <><bdi>{name}</bdi>: </>}{state}</p>
      {again && lookAgain && <Careful what={`look ${id}`} onAnswer={() => lookAgain(id)}>{say('again')}</Careful>}
      <button type="button" className="cut-close" aria-label={t('buttonClose')} onClick={() => setClosed(id)} />
    </section>
  );
}
