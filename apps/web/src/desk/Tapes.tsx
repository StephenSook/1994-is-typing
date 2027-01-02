import type { CSSProperties } from 'react';
import { HandLink } from '../extras/versus/Link';
import { useWords } from '../words/use';

export interface TapesProps {
  night: boolean;
  onNight: (on: boolean) => void;
  sound: boolean;
  onSound: (on: boolean) => void;
  onSit: () => void;
  /** On a phone nobody sits down: the old program is already at the top, and the sound is in the bar. The room opens the shop files and the proof instead. The entry above has a button with the word Receipt, so this one has the name of its window. */
  onLook?: (window: 'files' | 'proof') => void;
  /** Missing while there is no running computer to cut off. */
  onCut?: () => void;
  place?: CSSProperties;
}

/** Four strips of label tape: everything a visitor needs to know about the room. */
export function Tapes({ night, onNight, sound, onSound, onSit, onLook, onCut, place }: TapesProps) {
  const { t } = useWords();
  return (
    <div className="tapes" style={place}>
      {onLook
        ? <><button type="button" onClick={() => onLook('files')}><span>{t('windowFiles')}</span></button><button type="button" onClick={() => onLook('proof')}><span>{t('windowProof')}</span></button></>
        : <button type="button" data-tape="sit" onClick={onSit}><span>{t('buttonSit')}</span></button>}
      <button type="button" aria-pressed={night} onClick={() => onNight(!night)}><span>{t('buttonNight')}</span></button>
      {!onLook && <button type="button" aria-pressed={sound} onClick={() => onSound(!sound)}><span>{t('buttonSound')}</span></button>}
      <button type="button" data-tape="power" disabled={!onCut} onClick={onCut}><span>{t('buttonPower')}</span></button>
      {/* Small paper labels beside the tapes. Each opens a tab of its own, so the old computer stays as it is. */}
      <a href="/proof/" target="_blank" rel="noopener"><span>{t('howKnow')}</span></a>
      <a href="/setup/" target="_blank" rel="noopener"><span>{t('fitAsk')}</span></a>
      <HandLink />
    </div>
  );
}
