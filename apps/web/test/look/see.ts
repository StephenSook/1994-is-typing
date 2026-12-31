// The few checks on page elements that the look tests need, without one more package.
import { expect } from 'vitest';

const say = (pass: boolean, what: string) => ({ pass, message: () => `expected the element ${pass ? 'not ' : ''}to ${what}` });
/** A name inside a sentence stands between two marks that keep its reading direction. Nobody sees them. */
export const plain = (words: string) => words.replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
const text = (el: Element) => plain(el.textContent ?? '');
const seen = (el: Element): boolean => el.isConnected && getComputedStyle(el).display !== 'none' && !el.closest('[hidden]');

expect.extend({
  toBeOnPage: (el: Element) => say(el.isConnected, 'be on the page'),
  toBeSeen: (el: Element) => say(seen(el), 'be seen'),
  toHaveKeyboard: (el: Element) => say(document.activeElement === el, `have the keyboard, but ${document.activeElement?.outerHTML.slice(0, 90)} has it`),
  toRead: (el: Element, want: string | RegExp) => say(typeof want === 'string' ? text(el).includes(want) : want.test(text(el)), `read "${String(want)}", it reads "${text(el)}"`),
  toHold: (el: HTMLInputElement, want: string) => say(el.value === want, `hold "${want}", it holds "${el.value}"`),
  toBeExplained: (el: Element, want: string) => {
    const by = document.getElementById(el.getAttribute('aria-describedby') ?? '');
    return say(!!by && text(by) === want, `be explained by "${want}", it is explained by "${by ? text(by) : 'nothing'}"`);
  },
});

interface Seen<R> { toBeOnPage(): R; toBeSeen(): R; toHaveKeyboard(): R; toRead(want: string | RegExp): R; toHold(want: string): R; toBeExplained(want: string): R }
declare module 'vitest' {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unused-vars -- the shape is given by vitest
  interface Matchers<R extends void | Promise<void>, T = unknown> extends Seen<R> {}
}
