import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { Box, Places } from '../look/room';
import { carry, framed, wayAt } from './way';

/** Carries the form along while the eye moves. It draws nothing. */
export function Ride({ at, standing, root }: { at: Places; standing: boolean; root: RefObject<HTMLElement | null> }) {
  const seat = useRef<Box>(undefined);
  const { view, phone, frame } = at;
  useLayoutEffect(() => {
    const slot = root.current?.querySelector<HTMLElement>('.phone-slot');
    const page = slot?.querySelector<HTMLElement>('.ph');
    if (!slot || !page) return;
    slot.style.transform = '';
    const there = standing ? 0 : 1;
    const own = slot.getBoundingClientRect();
    if (!standing) seat.current = own;
    slot.toggleAttribute('data-rides', view !== there);
    if (view === there || !seat.current) return;
    const to = wayAt({ view, phone, frame }, seat.current);
    slot.style.transform = carry(own, to === phone ? framed(phone, own.width, page.getBoundingClientRect().width) : to);
  }, [root, standing, view, phone, frame]);
  return null;
}
