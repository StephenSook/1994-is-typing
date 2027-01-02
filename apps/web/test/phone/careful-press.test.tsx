// The real button, with every kind of press that came too early, too late or twice.
import { act, fireEvent, render } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Careful } from '../../src/phone/view/Careful';

/** How much later it is than the timers know: they could not run while the page was busy. */
let behind = 0;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  const now = performance.now.bind(performance);
  vi.spyOn(performance, 'now').mockImplementation(() => now() + behind);
});
afterEach(() => { vi.useRealTimers(); behind = 0; });
const pass = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
/** The page is busy: the clock goes on, and nothing of ours runs. */
const blocked = (ms: number) => { behind += ms; };
function page() {
  const said = vi.fn(); let to!: (what: string) => void;
  function P() { const [what, set] = useState('q1'); to = set; return <Careful what={what} onAnswer={() => said(what)}>x</Careful>; }
  const view = render(<P />);
  return { b: view.getByRole('button'), said, to: (what: string) => act(() => { to(what); }), draw: () => { view.rerender(<P />); } };
}
/** `at`: when the finger really did it. The page can hear of it much later. */
const event = (type: string, pointerId: number, at = performance.now()) => Object.defineProperty(Object.assign(new MouseEvent(type, { bubbles: true, detail: 1 }), { pointerId }), 'timeStamp', { value: at });
const down = (b: Element, id = 1, at?: number) => fireEvent(b, event('pointerdown', id, at));
const up = (b: Element, id = 1, type = 'pointerup') => fireEvent(b, event(type, id));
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
  pass(1000); pass(40);
  expect(b.getAttribute('aria-disabled')).toBe('false');
  up(b); click(b);
  expect(said).not.toHaveBeenCalled();
});
it('the page was busy, and its timer comes before the tap that waited: the button is not ready at once', () => {
  const { b, said, to } = page(); pass(1100); to('q2');
  blocked(1300); pass(1000); // the timer of this second runs now, more than a second late
  tap(b);
  expect(said).not.toHaveBeenCalled();
  pass(40); tap(b, 2);
  expect(said.mock.calls).toEqual([['q2']]);
});
it('the page was busy, and is drawn again for another reason before the tap that waited: the button is not ready by that', () => {
  const { b, said, to, draw } = page(); pass(1100); to('q2');
  blocked(1300); draw(); // a message of the line comes first
  tap(b);
  expect(said).not.toHaveBeenCalled();
  pass(1000); pass(40); tap(b, 2);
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
