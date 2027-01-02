// The real button, with every kind of press that came too early, too late or twice.
import { act, fireEvent, render } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Careful } from '../../src/phone/view/Careful';

/** A clock that can go on while nothing of ours runs, as on a busy page. What was due in that time runs once after it, and sees the later time. */
let now = 0;
let due: { at: number; run: () => void; id: number }[] = [];
let ids = 0;
/** How long the browser takes until it draws a frame. */
let frame = 16;
const later = (run: () => void, ms = 0) => { due.push({ at: now + ms, run, id: ++ids }); return ids; };
const never = (id?: number) => { due = due.filter((d) => d.id !== id); };
beforeEach(() => {
  [now, due, frame] = [5000, [], 16];
  vi.stubGlobal('setTimeout', later); vi.stubGlobal('clearTimeout', never);
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => later(run, frame)); vi.stubGlobal('cancelAnimationFrame', never);
  vi.spyOn(performance, 'now').mockImplementation(() => now);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const pass = (ms: number) => act(() => {
  const end = now + ms;
  for (let next; (next = due.sort((a, b) => a.at - b.at || a.id - b.id)[0]) && next.at <= end;) { due.shift(); now = Math.max(now, next.at); next.run(); }
  now = end;
});
const blocked = (ms: number) => { now += ms; };
function page() {
  const said = vi.fn(); let to!: (what: string) => void;
  function P() { const [what, set] = useState('q1'); to = set; return <Careful what={what} onAnswer={() => said(what)}>x</Careful>; }
  const view = render(<P />);
  return { b: view.getByRole('button'), said, to: (what: string) => act(() => { to(what); }), draw: () => { view.rerender(<P />); } };
}
/** `at`: when the finger really did it. The page can hear of it much later. */
const event = (type: string, pointerId: number, at = performance.now()) => Object.defineProperty(Object.assign(new MouseEvent(type, { bubbles: true, detail: 1 }), { pointerId }), 'timeStamp', { value: at });
const down = (b: Element, id = 1, at?: number) => fireEvent(b, event('pointerdown', id, at));
const up = (b: Element, id = 1, type = 'pointerup', at?: number) => fireEvent(b, event(type, id, at));
const click = (b: Element) => fireEvent(b, event('click', 1));
const tap = (b: Element, id = 1) => { down(b, id); up(b, id); click(b); };

it('the page was busy, and hears only later of a tap that came too early', () => {
  const { b, said, to } = page(); pass(1100); to('q2');
  const at = performance.now() + 128;
  blocked(1300); down(b, 1, at); up(b); click(b);
  expect(said).not.toHaveBeenCalled();
});
it('a browser that gives such a tap the later time: the button was not drawn ready, so it does not count either', () => {
  const { b, said, to } = page(); pass(1100); to('q2');
  blocked(1300); tap(b);
  expect(said).not.toHaveBeenCalled();
});
it('a press that began on a quiet button does not count, also when the button is ready before its click', () => {
  const { b, said, to } = page(); pass(1100); to('q2');
  blocked(1300); down(b);
  pass(1100);
  expect(b.getAttribute('aria-disabled')).toBe('false');
  up(b); click(b);
  expect(said).not.toHaveBeenCalled();
});
it('the page was busy, and its timer comes before the tap that waited: the time in which it was busy does not count', () => {
  const { b, said, to } = page(); pass(1100); to('q2');
  pass(300); blocked(1300); pass(0); // the timer runs now, more than a second late
  tap(b);
  pass(500); tap(b, 2);
  expect(said).not.toHaveBeenCalled();
  pass(400); tap(b, 3);
  expect(said.mock.calls).toEqual([['q2']]);
});
it.each([1500, 940])('the page was busy for %i ms before it could paint the question: a tap right after it is there does not count', (ms) => {
  const { b, said, to } = page(); pass(1100); to('q2');
  blocked(ms); pass(90); tap(b);
  expect(said).not.toHaveBeenCalled();
  pass(1100); tap(b, 2);
  expect(said.mock.calls).toEqual([['q2']]);
});
it('the second begins when the question is painted, also when nothing else was late', () => {
  const { b, to } = page(); pass(1100); frame = 800; to('q2');
  pass(1700);
  expect(b.getAttribute('aria-disabled')).toBe('true');
  pass(200);
  expect(b.getAttribute('aria-disabled')).toBe('false');
});
it('busy twice in a row, and a tap in the second time: the button is still quiet', () => {
  const { b, said, to } = page(); pass(1100); to('q2');
  pass(300); blocked(1000); pass(8); blocked(600); pass(0); tap(b);
  expect(said).not.toHaveBeenCalled();
});
it('a long busy time at the very end: the timer comes first, and the tap that waited has the time at which the page heard of it', () => {
  const { b, said, to } = page(); pass(1100); to('q2');
  pass(1000); blocked(600); pass(0); tap(b);
  expect(said).not.toHaveBeenCalled();
  pass(100); tap(b, 2);
  expect(said.mock.calls).toEqual([['q2']]);
});
it('one long time in which the page was busy counts almost nothing', () => {
  const { b, said, to } = page(); pass(1100); to('q2');
  pass(300); blocked(60000); pass(0); tap(b); pass(600); tap(b, 2);
  expect(said).not.toHaveBeenCalled();
  pass(300); tap(b, 3);
  expect(said.mock.calls).toEqual([['q2']]);
});
it('a page that is always busy, in pieces: the button gets ready in the end, and not early', () => {
  const { b, said } = page(); pass(20);
  const busy = (pieces: number) => { for (let i = 0; i < pieces; i++) { pass(10); blocked(240); pass(0); } };
  busy(90);
  expect(b.getAttribute('aria-disabled')).toBe('true');
  busy(15);
  expect(b.getAttribute('aria-disabled')).toBe('false');
  tap(b);
  expect(said).toHaveBeenCalledTimes(1);
});
it('a short busy time at the very end: a tap from before the button was ready does not count, also when the page hears of it after that', () => {
  const { b, said, to } = page(); pass(1100); to('q2');
  pass(1000); const at = now + 20; blocked(80); pass(0);
  expect(b.getAttribute('aria-disabled')).toBe('false');
  down(b, 1, at); up(b); click(b);
  expect(said).not.toHaveBeenCalled();
  tap(b, 2);
  expect(said.mock.calls).toEqual([['q2']]);
});
it.each([['two fingers', 2], ['the same finger or mouse twice', 1]])('a browser that was busy sends both presses first and then both clicks: %s, both too early, answer nothing', (_, second) => {
  const { b, said } = page(); pass(700);
  down(b, 1); up(b, 1); down(b, second); up(b, second);
  pass(1000);
  expect(b.getAttribute('aria-disabled')).toBe('false');
  click(b); click(b);
  expect(said).not.toHaveBeenCalled();
  pass(600); tap(b, 3);
  expect(said).toHaveBeenCalledTimes(1);
});
it('somebody taps and taps until the button is ready: the first tap after that answers', () => {
  const { b, said } = page();
  for (let i = 1; i < 6; i++) { pass(200); tap(b, i); }
  expect(said).not.toHaveBeenCalled();
  pass(200); tap(b, 6);
  expect(said).toHaveBeenCalledTimes(1);
});
it('the first of the two came too early and the second in time: only the second answers', () => {
  const { b, said } = page(); pass(1000); down(b, 1); up(b, 1); pass(100); down(b, 2); up(b, 2);
  click(b);
  expect(said).not.toHaveBeenCalled();
  click(b);
  expect(said).toHaveBeenCalledTimes(1);
});
it('the page was busy, and is drawn again for another reason before the tap that waited: the button is not ready by that', () => {
  const { b, said, to, draw } = page(); pass(1100); to('q2');
  pass(300); blocked(1300); draw(); // a message of the line comes first
  tap(b);
  expect(said).not.toHaveBeenCalled();
  pass(1100); tap(b, 2);
  expect(said.mock.calls).toEqual([['q2']]);
});
it('the finger went down too early, and its click comes late', () => {
  const { b, said } = page(); pass(700); down(b); up(b); pass(900); click(b);
  expect(said).not.toHaveBeenCalled();
  tap(b, 2);
  expect(said).toHaveBeenCalledTimes(1);
});
it('a finger from an older question does not answer a later one, and does not stop another finger', () => {
  const { b, said, to } = page(); pass(1100); down(b, 1); to('q2'); pass(1100);
  tap(b, 2);
  expect(said.mock.calls).toEqual([['q2']]);
  to('q3'); pass(1100); up(b, 1); click(b);
  expect(said.mock.calls).toEqual([['q2']]);
  tap(b, 3);
  expect(said.mock.calls).toEqual([['q2'], ['q3']]);
});
it('two taps before the first one showed anything are one answer, and after a second it can be given again', () => {
  const { b, said } = page(); pass(1100);
  act(() => { tap(b); tap(b); });
  tap(b);
  expect(said).toHaveBeenCalledTimes(1);
  pass(1100); tap(b);
  expect(said).toHaveBeenCalledTimes(2);
});
it('a cancelled press, a finger that slid off and a menu that took the end away leave no dead button', () => {
  const { b, said } = page(); down(b); up(b, 1, 'pointercancel'); pass(1100); fireEvent.click(b);
  expect(said).toHaveBeenCalledTimes(1);
  down(b, 2); up(b, 2); pass(1600); fireEvent.click(b); // a screen reader
  expect(said).toHaveBeenCalledTimes(2);
  down(b, 3); pass(5000); fireEvent.click(b); fireEvent.click(b); // nobody saw its end: one click is lost at most
  expect(said).toHaveBeenCalledTimes(3);
});
