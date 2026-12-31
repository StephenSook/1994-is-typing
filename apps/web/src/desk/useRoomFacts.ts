import { useEffect, useRef, useState } from 'react';
import type { Now } from '../app/now';
import type { OldScreenView } from '../look/crt';
import type { Room, RoomState } from '../look/room';
import { useWords } from '../words/use';
import { disksOf, lettersTyped, newReceipt, papersOf, powerOf, printed, receiptIds } from './roomFacts';
import type { DeskState, OldPicture } from './types';

/** This much of the brightest colour on the old screen lights the desk fully. */
const BRIGHT = 170;

/** The light of the old screen on the desk. It is asked twice a second at most, and only after a change. */
function useLight(view: OldScreenView | null, picture: OldPicture | undefined): number {
  const [light, setLight] = useState(0);
  const waiting = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    if (!view || !picture || waiting.current) return;
    const ask = (again: boolean) => {
      const now = Math.round(Math.min(1, Math.max(...view.light()) / BRIGHT) * 50) / 50;
      // The letters of the glass can come a moment after its first picture.
      waiting.current = now === 0 && again ? setTimeout(() => ask(false), 1500) : undefined;
      setLight(now);
    };
    waiting.current = setTimeout(() => ask(true), 500);
  }, [view, picture]);
  useEffect(() => () => { clearTimeout(waiting.current); waiting.current = undefined; }, [view]);
  return light;
}

/** Everything the room shows about the shop. It comes from the store, and the screen's light from its own picture. */
export function useRoomFacts({ now, machine, program }: DeskState, view: OldScreenView | null): Partial<RoomState> {
  const { t } = useWords();
  const light = useLight(view, now.page?.screen);
  // Receipts that were there when the page opened are old. The printer writes only what happens now.
  const [before, setBefore] = useState<ReadonlySet<string>>();
  if (!before && now.page && !now.page.needSnapshot) setBefore(receiptIds(now));
  return {
    ...powerOf(machine), light: machine === 'on' ? light : 0, papers: papersOf(now),
    printed: before ? printed(newReceipt(now, before), program, t) : [], disks: disksOf(program), program: machine === 'on' ? program.id : null,
  };
}

/** The keys go down for the letters that came on the old screen, and the light of the disk blinks when the file changed. */
export function useRoomMoves(room: Room | null, now: Now) {
  const last = useRef(now);
  useEffect(() => {
    const before = last.current;
    last.current = now;
    if (!room || before === now) return;
    for (const letter of lettersTyped(before, now)) room.press(letter);
    if (now.page?.bytes && now.page.bytes !== before.page?.bytes) room.read();
  }, [room, now]);
}
