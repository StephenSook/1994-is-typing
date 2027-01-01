import { expect, it } from 'vitest';
import { READ_FIRST, readFirst } from '../../src/phone/view/readFirst';

const setUp = () => { let now = 0; const first = readFirst(() => now); return { first, after: (ms: number) => { now += ms; } }; };

it('takes an answer only from a press that began after the question stood there for the whole time', () => {
  const { first, after } = setUp();
  first.shows('one');
  expect(first.answers()).toBe(false);
  after(READ_FIRST - 1);
  first.begins();
  after(500);
  expect(first.answers()).toBe(false); // it began too early and ended late
  first.begins();
  expect(first.answers()).toBe(true);
});
it('a press that began on the question before answers nothing', () => {
  const { first, after } = setUp();
  first.shows('one'); after(READ_FIRST);
  first.begins();
  first.shows('two'); after(READ_FIRST);
  expect(first.answers()).toBe(false);
});
it('a key that is held down answers nothing', () => {
  const { first, after } = setUp();
  first.shows('one'); after(READ_FIRST);
  first.begins(true);
  expect(first.answers()).toBe(false);
});
it('the same question, drawn again, goes on with its time, and one that nobody could see begins again', () => {
  const { first, after } = setUp();
  first.shows('one'); after(READ_FIRST / 2); first.shows('one'); after(READ_FIRST / 2);
  expect(first.ripe()).toBe(true);
  first.shows(); first.shows('one');
  expect(first.ripe()).toBe(false);
});
it('a screen reader sends only the click', () => {
  const { first, after } = setUp();
  first.shows('one'); after(READ_FIRST);
  expect(first.answers()).toBe(true);
});
