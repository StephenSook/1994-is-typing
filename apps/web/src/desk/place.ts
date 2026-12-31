// Where the room picture goes, so that both screens are always whole and at their real size.

type Box = readonly [left: number, top: number, right: number, bottom: number];

/** The measures that come with the room picture, in the pixels of the picture at size 1. */
export interface RoomSheet {
  plate: readonly number[];
  monitor: readonly number[];
  glass: readonly number[];
  phone: readonly number[];
  monitorLed: readonly number[];
  diskLed: readonly number[];
  keys: Readonly<Record<string, readonly (readonly number[])[]>>;
}

export interface Placed {
  /** Everything in the room is made this many times bigger on very large screens. */
  scale: number;
  /** Top left of the picture on the page, before the scale. */
  left: number;
  top: number;
  phone: { left: number; top: number; width: number; height: number };
}

const clamp = (low: number, value: number, high: number) => Math.min(high, Math.max(low, value));

export function placeRoom(sheet: RoomSheet, width: number, height: number): Placed {
  const [plateWidth, plateHeight] = sheet.plate as [number, number];
  const scale = Math.max(1, width / plateWidth, height / (plateHeight * 0.86));
  const w = width / scale;
  const h = height / scale;
  const monitor = sheet.monitor as unknown as Box;
  const phone = sheet.phone as unknown as Box;
  // Both screens together sit in the middle. The picture must still reach every edge of the page.
  const left = clamp(w - plateWidth, (w - (phone[2] - monitor[0])) / 2 - monitor[0], 0);
  const tall = phone[3] - phone[1];
  const top = clamp(h - plateHeight, Math.max(94 - monitor[1], (h - tall) / 2 + 16 - phone[1]), 0);
  const phoneTop = Math.max(20, top + phone[1]);
  return { scale, left, top, phone: { left: left + phone[0], top: phoneTop, width: phone[2] - phone[0], height: Math.min(tall, h - phoneTop - 16) } };
}
