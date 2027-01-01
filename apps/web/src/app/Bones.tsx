import type { Layout } from '../desk/useSize';
import { brand } from '../words';
import { useWords } from '../words/use';
import { Name } from './Name';
import type { Now } from './now';

/** The old computer's place while its part of the page loads. Same sizes, so nothing moves when it comes. */
export function Bones({ layout, now }: { layout: Layout; now: Now }) {
  const { t } = useWords();
  // The picture of the room is in the page itself, under everything else.
  if (layout === 'room' || layout === 'stack') return <header className="backroom room-place"><Name /></header>;
  return (
    <>
      <header className="bar"><h1><bdi dir="ltr">{brand}</bdi></h1></header>
      {layout === 'phone'
        ? <section className="strip"><div className="strip-glass"><p className="strip-wait">{t(now.link === 'off' ? (import.meta.env.MODE === 'pages' ? 'practiceCopy' : 'notConnected') : 'machine_starting')}</p></div></section>
        : <div className="office" />}
    </>
  );
}
