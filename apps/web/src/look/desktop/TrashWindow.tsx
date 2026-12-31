import { useEffect, useState } from 'react';
import { PixelPicture } from './PixelPicture';

const LINES = ['1 thing in the trash.', 'It came back.', 'It came back again.', 'It always comes back.', 'You can stop now. It will not.'] as const;

/** The quote for a rewrite. Every old shop has one, and it always comes back. */
export function TrashWindow({ onFull }: { onFull?: (full: boolean) => void }) {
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
            <PixelPicture name="letter" size={3} /><span>Rewrite in the cloud, quote 2009.doc</span>
          </button>
        )}
      </div>
      <p role="status">{gone ? 'The trash is empty.' : read ? 'This file needs a newer computer.' : LINES[Math.min(times, LINES.length - 1)]}</p>
      <div className="win-buttons"><button type="button" disabled={gone} onClick={() => { setRead(false); setGone(true); }}>Empty the trash</button></div>
    </div>
  );
}
