import { brand } from '../../words';
import { PixelPicture } from './PixelPicture';
import './saver.css';

/** The screen saver of the old desktop: the shop cat drifts over an empty desk. It covers no window, because there is none.
 *  Two plain movements in steps, one to the side and one up and down, so the browser does it without our code. */
export default function Saver({ width, height }: { width: number; height: number }) {
  // Eight pixels at a time, as an old computer would. About one step every tenth of a second.
  const steps = (way: number) => Math.max(1, Math.floor(way / 8));
  const [across, down] = [steps(width - 220), steps(height - 120)];
  return (
    <div className="saver" aria-hidden="true">
      <div className="saver-across" style={{ '--way': `${across * 8}px`, animationDuration: `${across * 0.09}s`, animationTimingFunction: `steps(${across})` } as React.CSSProperties}>
        <div className="saver-down" style={{ '--way': `${down * 8}px`, animationDuration: `${down * 0.11}s`, animationTimingFunction: `steps(${down})` } as React.CSSProperties}>
          <PixelPicture name="cat" size={5} /><span>{brand}</span>
        </div>
      </div>
    </div>
  );
}
