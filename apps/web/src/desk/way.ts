// The way of the form between the phone in the room and its place beside the old desktop. The eye leans past the phone:
// so the form leaves the window together with the phone of the picture, and then comes in beside the desktop. Back is the same way.
import type { Box, Places } from '../look/room';

const GAP = 40;
/** From here on the phone of the picture is out of the window, and the form may come in on its own. */
const PAST = 0.7;

/** Where the form is now. `seat` is its place beside the desktop. */
export function wayAt({ view, phone, frame }: Pick<Places, 'view' | 'phone' | 'frame'>, seat: Box): Box {
  if (view >= 1) return seat;
  if (phone && phone.x < frame.width) return phone;
  // Out of the window, on the side where the seat is.
  const onRight = seat.x + seat.width / 2 > frame.width / 2;
  const out = onRight ? frame.width + GAP : -seat.width - GAP;
  return { x: out + (seat.x - out) * Math.max(0, (view - PAST) / (1 - PAST)), y: seat.y, width: seat.width, height: seat.height };
}

/** Moves an element from the place its style gives it to another one, without a new layout of what is inside. */
export const carry = (own: Box, to: Box): string => `translate(${to.x - own.x}px, ${to.y - own.y}px) scale(${to.width / own.width}, ${to.height / own.height})`;

/** The place of a page with the frame of the phone around it. `own` and `inner` are the widths with and without that frame. */
export const framed = (box: Box, own: number, inner: number): Box => {
  const edge = ((own - inner) / 2) * (box.width / inner);
  return { x: box.x - edge, y: box.y - edge, width: box.width + 2 * edge, height: box.height + 2 * edge };
};
