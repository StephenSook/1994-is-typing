import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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

/** On a phone the line stands above the form. But whoever pulled the strip in the room under the form is far away from there, and gets it in that room. */
function roomOf(layout: Layout): Element | null {
  if (layout !== 'phone') return null;
  const room = document.querySelector('.under-room');
  const strip = room?.querySelector('[data-tape=power]')?.getBoundingClientRect();
  return strip && strip.bottom > 0 && strip.top < window.innerHeight ? room! : null;
}
/** What became of the entry that the last power cut was about. */
export default function PowerCard({ state: { now, form, act }, layout }: { state: DeskState; layout: Layout }) {
  const { t } = useWords();
  const say = useSay();
  const [closed, setClosed] = useState<string>();
  const ask = now.asks?.findLast((a) => a.q.kind === 'cut');
  /** Each cut is told where it was asked. */
  const [place, setPlace] = useState(() => ({ id: ask?.id, room: roomOf(layout) }));
  if (place.id !== ask?.id) setPlace({ id: ask?.id, room: roomOf(layout) });
  // Only about an entry that somebody sees the shop is asked.
  useSeen(act, 'power', ask?.q.jobId === undefined || ask.id === closed ? [] : [ask.q.jobId]);
  const said = cutSaid(now, form, { t, say });
  const room = layout === 'phone' && place.room?.isConnected ? place.room : null;
  const line = useRef<HTMLElement>(null);
  const shown = useRef<string>(undefined);
  // In that room it comes after everything else, so nothing moves for it. The page goes down only as far as it needs, and not when the person has gone on.
  useLayoutEffect(() => {
    if (!room || !line.current) return;
    const { top, bottom } = line.current.getBoundingClientRect();
    if (shown.current !== said?.id || (bottom > 0 && top < window.innerHeight)) line.current.scrollIntoView({ block: 'nearest' });
    shown.current = said?.id;
  }, [room, said?.id, said?.name, said?.state]);
  if (!said || said.id === closed) return null;
  const { id, title, name, state, again } = said;
  const { lookAgain } = act;
  const card = (
    <section ref={line} className={`${hasPlace(layout) ? 'cut-card' : 'cut-line'}${layout === 'phone' ? '' : ' on-picture'}`} aria-label={title}>
      <h2>{title}</h2>
      <p role="status">{name && <><bdi>{name}</bdi>: </>}{state}</p>
      {again && lookAgain && <Careful what={`look ${id}`} onAnswer={() => lookAgain(id)}>{say('again')}</Careful>}
      <button type="button" className="cut-close" aria-label={t('buttonClose')} onClick={() => setClosed(id)} />
    </section>
  );
  return room ? createPortal(card, room) : card;
}
