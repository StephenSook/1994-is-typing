import type { CSSProperties } from 'react';
import { useWords } from '../words/use';

export interface TapesProps {
  night: boolean;
  onNight: (on: boolean) => void;
  sound: boolean;
  onSound: (on: boolean) => void;
  onSit: () => void;
  /** Missing while there is no running computer to cut off. */
  onCut?: () => void;
  place?: CSSProperties;
}

/** Four strips of label tape under the glass: everything a visitor needs to know about the room. */
export function Tapes({ night, onNight, sound, onSound, onSit, onCut, place }: TapesProps) {
  const { t } = useWords();
  return (
    <div className="tapes" style={place}>
      <button type="button" data-tape="sit" onClick={onSit}><span>{t('buttonSit')}</span></button>
      <button type="button" aria-pressed={night} onClick={() => onNight(!night)}><span>{t('buttonNight')}</span></button>
      <button type="button" aria-pressed={sound} onClick={() => onSound(!sound)}><span>{t('buttonSound')}</span></button>
      <button type="button" data-tape="power" disabled={!onCut} onClick={onCut}><span>{t('buttonPower')}</span></button>
      {/* A small paper label beside the tapes. It opens a tab of its own, so the old computer stays as it is. */}
      <a href="/proof/" target="_blank" rel="noopener"><span>{t('howKnow')}</span></a>
    </div>
  );
}
