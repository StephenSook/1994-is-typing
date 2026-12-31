import { useEffect, useState } from 'react';
import { useWords } from '../../words/use';
import { PixelPicture } from './PixelPicture';

/** The quote for a rewrite. Every old shop has one, and it always comes back. */
export function TrashWindow({ onFull }: { onFull?: (full: boolean) => void }) {
  const { t } = useWords();
  const [gone, setGone] = useState(false);
  const [times, setTimes] = useState(0);
  const [read, setRead] = useState(false);

  useEffect(() => {
    onFull?.(!gone);
    if (!gone) return;
    const back = setTimeout(() => { setGone(false); setTimes((n) => n + 1); }, 1400);
    return () => clearTimeout(back);
  }, [gone, onFull]);

  return (
    <div className="trash">
      <div className="trash-in">
        {!gone && (
          <button type="button" className="trash-file" key={times} data-back={times > 0 || undefined} onClick={() => setRead(true)}>
            <PixelPicture name="letter" size={3} /><span>{t('trashFile')}</span>
          </button>
        )}
      </div>
      <p role="status">{gone ? t('trashEmpty') : read ? t('trashOld') : times > 0 && t('trashBack')}</p>
      <div className="win-buttons"><button type="button" aria-disabled={gone} onClick={() => { if (gone) return; setRead(false); setGone(true); }}>{t('buttonEmpty')}</button></div>
    </div>
  );
}
