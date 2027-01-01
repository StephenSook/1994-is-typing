import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { OldGlass } from '../desk/OldGlass';
import { useSize } from '../desk/useSize';
import { useWords } from '../words/use';
import { indexAt, lengthOf, pictureAt, stopsOf, type Tape } from './tape';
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
  /** The same as `at`, for what goes on between two drawings. */
  const here = useRef(0);
  const go = useCallback((ms: number) => { here.current = ms; setAt(ms); }, []);
  const [runs, setRuns] = useState(() => !calm());
  const ended = at >= length;

  useEffect(() => {
    if (!runs) return;
    /** At the end nothing is drawn any more, and the button says Play again. False: that was the end. */
    const on = (ms: number) => { go(Math.min(length, ms)); if (ms >= length) setRuns(false); return ms < length; };
    if (calm()) {
      const id = setInterval(() => on(stopsOf(tape).find((s) => s > here.current) ?? length), STOP_MS);
      return () => clearInterval(id);
    }
    let before = performance.now();
    const step = (now: number) => {
      const more = now - before;
      before = now;
      if (on(here.current + more)) frame = requestAnimationFrame(step);
    };
    let frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [runs, tape, length, go]);
  const playing = runs && !ended;

  const index = indexAt(tape, at);
  const shot = tape.shots[index]!;
  const picture = useMemo(() => pictureAt(tape, index), [tape, index]);
  const last = tape.shots.slice(0, index + 1).findLast((s) => s.box)?.box;
  const boxOf = (key?: string) => phone.fields.find((f) => f.key === key);
  const box = boxOf(shot.box);
  const near = boxOf(last)?.box.at;
  const whole = width >= 720;
  const step = ended ? phone.status?.title : box ? t('typingBox', { label: box.label }) : t(shot.state);
  return (
    <div className="x-replay">
      <p className="x-line">{tape.typed === undefined ? words.t('replayAt', { time: words.time(tape.began) }) : words.t('replayWhen', { time: words.time(tape.began), length: words.seconds(tape.typed) })}{!tape.whole && <strong>{words.t('replayGap')}</strong>}</p>
      <div className="x-glass">
        <OldGlass label={words.t('replay')} lang={phone.form.oldLanguage} picture={picture} box={box?.box.at} follow={whole ? null : { rows: 13, near: near && { row: near[0], col: near[1], length: near[2] } }} glass="off" />
      </div>
      <p className="x-step">{step}</p>
      <div className="x-play">
        <button type="button" onClick={() => { if (ended) go(0); setRuns(!playing); }}>
          <svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d={playing ? 'M4 3h4v14H4zM12 3h4v14h-4z' : 'M5 2.5v15l12-7.5z'} /></svg>
          {words.t(playing ? 'pause' : 'play')}
        </button>
        <input type="range" min={0} max={Math.ceil(length / 100) * 100} step={100} value={at} aria-label={words.t('place')} aria-valuetext={`${words.seconds(at)}. ${step}`} onChange={(e) => { setRuns(false); go(Number(e.target.value)); }} />
      </div>
    </div>
  );
}
