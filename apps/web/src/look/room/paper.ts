// The printer's paper: green bars, feed holes, and the receipt that the page hands over.
import { PLACES } from './places.ts';

const T = PLACES.things;
/** Width of the paper, in units of 10 cm. */
const WIDE = T.paperWidth;
/** The whole way of the paper, from the slot up and over the back. */
const WAY = T.paperLength;
const DOTS = 300;
/** The writing starts close to the holes: on most screens the window cuts the paper off at its right side. */
const MARGIN = 0.14;
const STEP = 0.105;
const HELD_LINES = 44;

/** Part of the way that hangs out before anything is printed. */
export const REST = T.restPaper;
export const LINES = {
  /** How far one line pushes the paper, as a part of the way. */
  step: STEP / WAY,
  /** How much paper the picture holds, as a part of the way. Longer receipts lose their end here only. */
  held: REST + (HELD_LINES * STEP) / WAY,
};

/** Draws the paper from its free end down. Printed lines start where the blank end stops. */
export function drawReceipt(lines: readonly string[], font = 'ui-monospace, Menlo, Consolas, monospace'): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(WIDE * DOTS);
  canvas.height = Math.round(LINES.held * WAY * DOTS);
  const c = canvas.getContext('2d');
  if (!c) return canvas;
  const u = (v: number) => v * DOTS;
  const long = LINES.held * WAY;
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.fillStyle = '#c4e6cf';
  for (let i = 1; i * 0.19 < long; i += 2) c.fillRect(u(0.17), u(i * 0.19), u(WIDE - 0.34), u(0.19));
  c.fillStyle = '#2a2723';
  for (let y = 0.09; y < long; y += 0.127) {
    for (const x of [0.075, WIDE - 0.075]) {
      c.beginPath();
      c.arc(u(x), u(y), u(0.031), 0, Math.PI * 2);
      c.fill();
    }
  }
  c.fillStyle = '#26222b';
  c.font = `600 ${u(0.088)}px ${font}`;
  c.textBaseline = 'alphabetic';
  lines.slice(0, HELD_LINES).forEach((line, i) => c.fillText(line, u(MARGIN), u(REST * WAY + (i + 0.76) * STEP)));
  return canvas;
}
