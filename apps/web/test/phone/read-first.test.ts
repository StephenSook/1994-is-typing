import { expect, it } from 'vitest';
import { READ_FIRST, readFirst } from '../../src/phone/view/readFirst';

const setUp = () => { let now = 0; const first = readFirst(() => now); return { first, after: (ms: number) => { now += ms; } }; };
const ready = () => { const all = setUp(); all.first.shows('one'); all.after(READ_FIRST); return all; };

it('takes an answer only from a press that began after the question stood there for the whole time', () => {
  const { first, after } = setUp();
  first.shows('one');
  expect(first.answers('one')).toBe(false);
  after(READ_FIRST - 1);
  first.begins('one');
  after(500);
  expect(first.answers('one')).toBe(false); // it began too early and ended late
  first.begins('one');
  expect(first.answers('one')).toBe(true);
});
it('a press that began on the question before answers nothing', () => {
  const { first, after } = ready();
  first.begins('one');
  first.shows('two'); after(READ_FIRST);
  expect(first.answers('two')).toBe(false);
});
it('a question that is drawn and that nobody said is there yet takes nothing, however long the one before stood', () => {
  const { first } = ready();
  expect(first.ripe('two')).toBe(false);
  expect(first.answers('two')).toBe(false);
  first.begins('two');
  expect(first.answers('two')).toBe(false);
});
it('a held Enter clicks again and again, and only its first click can answer', () => {
  const { first, after } = ready();
  first.begins('one', undefined, 'key');
  expect(first.answers('one')).toBe(true);
  first.shows('two'); after(2 * READ_FIRST);
  for (let i = 0; i < 3; i++) { first.repeats(); expect(first.answers('two')).toBe(false); }
});
it('a key that went down somewhere else answers nothing here', () => {
  const { first } = ready();
  first.repeats();
  expect(first.answers('one')).toBe(false);
});
it('a held Space answers when it is let go, if it went down in time', () => {
  const { first, after } = ready();
  first.begins('one', undefined, 'key'); after(600); first.repeats(); first.repeats();
  expect(first.answers('one')).toBe(true);
  const early = setUp();
  early.first.shows('one'); early.first.begins('one', undefined, 'key'); early.after(READ_FIRST); early.first.repeats();
  expect(early.first.answers('one')).toBe(false);
});
it('a finger that went down early and slid away is forgotten', () => {
  const { first, after } = setUp();
  first.shows('one'); after(300); first.begins('one'); after(900); first.ends();
  expect(first.answers('one'), 'its own click, right after').toBe(false);
  first.begins('one'); first.shows('two'); first.ends(); after(5000);
  expect(first.answers('two'), 'a screen reader, much later').toBe(true);
});
it('a key that is down while the keyboard goes away is forgotten, and a finger is not', () => {
  const { first, after } = setUp();
  first.shows('one'); first.begins('one', undefined, 'key'); first.leaves('key'); after(READ_FIRST);
  expect(first.answers('one')).toBe(true);
  first.shows('two'); first.begins('two'); first.leaves('key'); after(READ_FIRST);
  expect(first.answers('two')).toBe(false);
});
it('the same question, drawn again, goes on with its time, and one that nobody could see begins again', () => {
  const { first, after } = setUp();
  first.shows('one'); after(READ_FIRST / 2); first.shows('one'); after(READ_FIRST / 2);
  expect(first.ripe('one')).toBe(true);
  first.shows(); first.shows('one');
  expect(first.ripe('one')).toBe(false);
});
it('a screen reader sends only the click', () => {
  const { first } = ready();
  expect(first.answers('one')).toBe(true);
});
it('the time of the press counts, not the time at which a busy page heard of it', () => {
  const { first, after } = setUp();
  first.shows('one'); after(1300);
  first.begins('one', 128);
  expect(first.answers('one')).toBe(false);
  first.begins('one', 99999); // a clock that is ahead says nothing more than now
  expect(first.answers('one')).toBe(true);
});
it('an answer begins the second again', () => {
  const { first, after } = ready();
  expect(first.answers('one')).toBe(true);
  expect(first.answers('one')).toBe(false);
  after(READ_FIRST);
  expect(first.answers('one')).toBe(true);
});
it('a press that is over is forgotten when its click cannot come any more, and not before', () => {
  const { first, after } = setUp();
  const early = (at: number) => { first.begins('one', at, 1); first.ends(1, at + 30); first.begins('one', at + 600, 1); first.ends(1, at + 630); };
  first.shows('one'); after(900);
  early(200); // long apart for the person, and the page heard of both at once
  after(200);
  expect([first.answers('one', true), first.answers('one', true)]).toEqual([false, false]);
  first.begins('one', undefined, 1); first.shows('two'); first.ends(1); after(READ_FIRST); // it slid away
  first.begins('two', undefined, 1); first.ends(1);
  expect(first.answers('two', true)).toBe(true);
});
