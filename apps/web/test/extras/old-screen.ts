// Pictures of the real old form, with letters that a test writes into its boxes.
import { customer } from '../../src/app/programs/sccv';
import type { OldPicture } from '../../src/desk/types';
import type { Page } from '../../src/phone/page';
import frames from '../look/frames/sccv.json';

const bytes = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
let frame = 0;
export type Seen = NonNullable<Page['screen']>;

export function screen(step: string, boxes: Record<string, string> = {}): Seen {
  const found = frames.screens.find((s) => s.step === step);
  if (!found) throw Error(`There is no picture of ${step}`);
  const picture: Seen = { rows: 25 as const, cols: 80 as const, frame: ++frame, cells: bytes(found.cells), colours: bytes(found.colours), cursor: [0, 0] as [number, number], table: frames.table };
  for (const [key, text] of Object.entries(boxes)) picture.cells.set([...text].map((c) => c.charCodeAt(0)), cell(key));
  return picture;
}
export const box = (key: string) => customer.fields.find((f) => f.key === key)!.box.at;
export const cell = (key: string) => box(key)[0] * 80 + box(key)[1];
/** What stands in a box of this picture. */
export const inBox = (picture: OldPicture, key: string) => String.fromCharCode(...picture.cells.slice(cell(key), cell(key) + box(key)[2])).replaceAll('\0', ' ').trimEnd();
