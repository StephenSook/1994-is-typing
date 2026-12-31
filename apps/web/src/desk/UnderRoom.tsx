import { useEffect, useRef, useState } from 'react';
import { useWords } from '../words/use';
import RoomView, { type RoomViewProps } from './RoomView';

/** Under this width a picture of the room has its own shape. Wider windows see more of the desk. */
const shape = (width: number) => (width < 768 ? Math.round((width * 870) / 760) : 640);

/** The whole room under the form of a phone. It is drawn when somebody scrolls to it. */
export default function UnderRoom(p: Omit<RoomViewProps, 'height' | 'standing' | 'under'>) {
  const { t } = useWords();
  const place = useRef<HTMLElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const watch = new IntersectionObserver((seen) => { if (seen.some((s) => s.isIntersecting)) { setNear(true); watch.disconnect(); } }, { rootMargin: '120px' });
    watch.observe(place.current!);
    return () => watch.disconnect();
  }, []);
  const height = shape(p.width);
  return (
    <section ref={place} className="under-room" aria-label={t('desktop')} style={{ minHeight: height + 138 }}>
      {near && <RoomView {...p} height={height} standing under />}
    </section>
  );
}
