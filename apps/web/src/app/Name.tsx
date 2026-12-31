import type { CSSProperties } from 'react';
import { brand } from '../words';
import { useWords } from '../words/use';

/** The name on the printer paper above the monitor. `place` comes from the room. Without one it lies where the picture rests. */
export function Name({ place, practising }: { place?: CSSProperties; practising?: boolean }) {
  const { t } = useWords();
  return (
    <div className={place ? 'name' : 'name on-picture'} style={place}>
      <h1><bdi dir="ltr">{brand}</bdi></h1>
      <p>{t(practising ? 'practiceCopy' : 'intro')}</p>
    </div>
  );
}
