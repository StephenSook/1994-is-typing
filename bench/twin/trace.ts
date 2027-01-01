// Finds the first step where the two typers did not do the same.
import type { Note } from './driver';

/** `n` counts the keys of this side, `turn` the times that it began from the top. */
export interface Step { n: number; turn: number; key: string; at: string; asks: string }
const name = (letter: number, scan: number) => (letter === 13 ? 'Enter' : letter === 27 ? 'Escape' : letter ? String.fromCharCode(letter) : `scan ${scan}`);
export function steps(notes: readonly Note[]): Step[] {
  let [n, turn] = [0, 0];
  return notes.flatMap((x) => {
    if (x.t === 'begin') turn++;
    return x.t === 'key' ? [{ n: ++n, turn, key: name(x.letter, x.scan), at: x.at, asks: x.asks }] : [];
  });
}

/** Two habits differ on every entry and change nothing, so they are not "the first step". Ours leaves out the zeros in front of a
 *  postcode, and it types spaces into an empty box with a pattern.. Ours also closes the
 *  customer that its own last check left open (R, Escape). */
const PATTERNS = new Set(['postcode', 'phone', 'rg', 'cic']);
function habitsOff(all: readonly Step[]): Step[] {
  return all.filter((s, i) => {
    if (s.asks.startsWith('Cliente ja cadastrado') && s.key === 'R' && all[i + 1]?.key === 'Escape') return false;
    if (s.key === 'Escape') return false;
    if (!PATTERNS.has(s.at)) return true;
    if (s.key === 'Enter' || s.key === ' ') return false;
    return !(s.at === 'postcode' && s.key === '0' && all[i - 1]?.at !== 'postcode');
  });
}

export interface Parting { plain: Step | null; ours: Step | null; /** Why our side pressed nothing there. */ why?: string }
/** null when both pressed the same keys in the same boxes. A side that pressed nothing more in that turn has null there. */
export function parting(plain: readonly Note[], ours: readonly Note[]): Parting | null {
  const [a, b] = [plain, ours].map((n) => habitsOff(steps(n))) as [Step[], Step[]];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const [x, y] = [a[i], b[i]];
    if (x?.key === y?.key && x?.at === y?.at && x?.turn === y?.turn) continue;
    if (x && y && x.turn === y.turn) return { plain: x, ours: y };
    // One of them had ended its turn. The last thing that our side said before it began again is the reason.
    const turn = b[i - 1]?.turn ?? 1;
    let seen = 0;
    const end = ours.find((n) => { if (n.t === 'begin') seen++; return n.t === 'end' && seen === turn; });
    const mine = y && x && y.turn > x.turn ? null : y ?? null;
    return { plain: x && y && x.turn > y.turn ? null : x ?? null, ours: mine, ...(!mine && end?.t === 'end' && end.how !== 'finished' && { why: end.how }) };
  }
  return null;
}

/** Every key as one line of text: the place, and what was pressed there. "~" is Enter, <83> a byte of the old letter table. What the test planted stands in { }. */
export function written(notes: readonly Note[]): string {
  let [text, at] = ['', ''];
  const close = () => { if (at) text += ']'; at = ''; };
  for (const n of notes) {
    if (n.t === 'begin') { close(); text += text ? ' / begins again: ' : ''; }
    if (n.t === 'planted') { close(); text += ` {${n.what}}`; }
    if (n.t !== 'key') continue;
    if (n.at !== at) { close(); at = n.at; text += ` ${at}[`; }
    text += n.letter === 13 ? '~' : n.letter === 27 ? '(Escape)' : n.letter > 126 ? `<${n.letter.toString(16)}>` : String.fromCharCode(n.letter);
  }
  close();
  return text.trim();
}
