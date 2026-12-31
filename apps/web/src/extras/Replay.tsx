import { useEffect, useState } from 'react';
import { OldGlass } from '../desk/OldGlass';
import { useSize } from '../desk/useSize';
import { useWords } from '../words/use';
import { lengthOf, shotAt, stopsOf, typingTime, type Tape } from './tape';
import type { PartProps } from './Sheet';

/** How long one stop stands for people who want no motion. */
const STOP_MS = 1400;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** What this page saw while the entry was typed, at the speed at which it happened. */
export function Replay({ phone, words, tape }: PartProps & { tape: Tape }) {
  const { t } = useWords();
  const [width] = useSize();
  const length = lengthOf(tape);
  const [at, setAt] = useState(0);
  const [runs, setRuns] = useState(() => !calm());
  const ended = at >= length;

  useEffect(() => {
    if (!runs) return;
    if (calm()) {
      const id = setInterval(() => setAt((was) => { const next = stopsOf(tape).find((s) => s > was) ?? length; if (next >= length) setRuns(false); return next; }), STOP_MS);
      return () => clearInterval(id);
    }
    let frame = 0;
    let before = performance.now();
    const step = (now: number) => {
      const more = now - before;
      before = now;
      setAt((was) => Math.min(length, was + more));
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [runs, tape, length]);
  const playing = runs && !ended;

  const shot = shotAt(tape, at);
  const last = tape.shots.findLast((s) => s.at <= shot.at && s.box)?.box;
  const boxOf = (key?: string) => phone.fields.find((f) => f.key === key);
  const box = boxOf(shot.box);
  const near = boxOf(last)?.box.at;
  const whole = width >= 720;
  const step = ended ? phone.status?.title : box ? t('typingBox', { label: box.label }) : t(shot.state);
  return (
    <div className="x-replay">
      <p className="x-line">{words.t('replayWhen', { time: words.time(tape.began), length: words.seconds(typingTime(tape)) })}{!tape.whole && <strong>{words.t('replayGap')}</strong>}</p>
      <div className="x-glass">
        <OldGlass label={words.t('replay')} lang={phone.form.oldLanguage} picture={shot.screen} box={box?.box.at} follow={whole ? null : { rows: 13, near: near && { row: near[0], col: near[1], length: near[2] } }} glass="off" />
      </div>
      <p className="x-step">{step}</p>
      <div className="x-play">
        <button type="button" onClick={() => { if (ended) setAt(0); setRuns(!playing); }}>
          <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d={playing ? 'M4 3h4v14H4zM12 3h4v14h-4z' : 'M5 2.5v15l12-7.5z'} /></svg>
          {words.t(playing ? 'pause' : 'play')}
        </button>
        <input type="range" min={0} max={Math.ceil(length / 100) * 100} step={100} value={at} aria-label={words.t('place')} aria-valuetext={`${words.seconds(at)}. ${step}`} onChange={(e) => { setRuns(false); setAt(Number(e.target.value)); }} />
      </div>
    </div>
  );
}
