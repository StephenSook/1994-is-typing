import { act, render } from '@testing-library/react';
import { StrictMode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { RoomBehind, type Places, type Room, type RoomEvent } from '../../src/look/room/index.ts';

beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); });

it('is in the page from the first paint, with every place in page pixels', () => {
  const seen: Places[] = [];
  const { container, rerender } = render(<RoomBehind width={1280} height={800} live="never">{(at) => { seen.push(at); return <p>over</p>; }}</RoomBehind>);
  expect(container.querySelectorAll('.backroom-still').length).toBe(1);
  expect(seen[0]!.phone!.width).toBe(354);
  expect(seen[0]!.program).toMatchObject({ width: 640, height: 400, step: 1 });
  rerender(<RoomBehind width={2560} height={1440} live="never">{(at) => { seen.push(at); return <p>over</p>; }}</RoomBehind>);
  expect(seen.at(-1)!.program).toMatchObject({ width: 960, height: 600, step: 1.5 });
});

it('makes one room even when React mounts it twice, and takes its things away again', () => {
  const rooms: (Room | null)[] = [];
  const onRoom = (r: Room | null) => { rooms.push(r); };
  const { container, unmount } = render(<StrictMode><RoomBehind width={1280} height={800} live="never" onRoom={onRoom} /></StrictMode>);
  expect(container.querySelectorAll('.backroom-picture').length).toBe(1);
  expect(container.querySelectorAll('.backroom-flat').length).toBe(1);
  expect(rooms.at(-1)).not.toBeNull();
  unmount();
  expect(rooms.at(-1)).toBeNull();
});

it('presses a key for each new letter, and blinks for each new read, but not for the first ones it gets', () => {
  const told: RoomEvent[] = [];
  const show = (typed: { letter: string; at: number } | undefined, read: number) => <RoomBehind width={1280} height={800} live="never" read={read} {...(typed ? { typed } : {})} onEvent={(e) => { told.push(e); }} />;
  const { rerender } = render(show({ letter: 'X', at: 1 }, 7));
  expect(told).toEqual([]);
  act(() => rerender(show({ letter: 'A', at: 2 }, 7)));
  act(() => rerender(show({ letter: 'A', at: 2 }, 7)));
  act(() => rerender(show({ letter: 'A', at: 3 }, 8)));
  expect(told).toEqual([{ type: 'key', key: 'A' }, { type: 'key', key: 'A' }, { type: 'disk-reads' }]);
});

it('goes back to the plain room when a wish is no longer there', () => {
  const told: RoomEvent[] = [];
  const onEvent = (e: RoomEvent) => { told.push(e); };
  const { rerender } = render(<RoomBehind width={1280} height={800} live="never" night onEvent={onEvent} />);
  rerender(<RoomBehind width={1280} height={800} live="never" onEvent={onEvent} />);
  expect(told).toEqual([{ type: 'night', on: false }]);
});
