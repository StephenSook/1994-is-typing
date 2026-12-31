import { useEffect, useRef, useState } from 'react';
import { keyOf, lettersTyped } from './keys';
import type { RoomSheet } from './place';
import type { OldPicture } from './types';

interface Props {
  picture?: OldPicture;
  keys: RoomSheet['keys'];
  /** The same keyboard with every key down. Only the pressed keys are shown from it. */
  down: string;
  /** The part of the room picture that "down" covers: left, top, width, height. */
  area: readonly [number, number, number, number];
}

/** The old keyboard types with nobody there. A key moves only for a letter that really appeared on the old screen. */
export function Keyboard({ picture, keys, down, area }: Props) {
  const before = useRef<OldPicture>(undefined);
  const [pressed, setPressed] = useState<{ frame: number; names: string[] }>();

  useEffect(() => {
    const was = before.current;
    before.current = picture;
    if (!picture || !was) return;
    const names = [...new Set([...lettersTyped(was, picture)].map(keyOf).filter((k): k is string => !!k && k in keys))];
    if (names.length) setPressed({ frame: picture.frame, names });
  }, [picture, keys]);

  useEffect(() => {
    if (!pressed) return;
    const up = setTimeout(() => setPressed(undefined), 130);
    return () => clearTimeout(up);
  }, [pressed]);

  const [left, top, width, height] = area;
  return (
    <div className="room-keys" aria-hidden="true" style={{ left, top, width, height }}>
      {pressed?.names.map((name) => (
        <i key={name} data-key={name} style={{ backgroundImage: `url(${down})`, clipPath: `polygon(${keys[name]!.map(([x, y]) => `${x! - left}px ${y! - top}px`).join(',')})` }} />
      ))}
    </div>
  );
}
