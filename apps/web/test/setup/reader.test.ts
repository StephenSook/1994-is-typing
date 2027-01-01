import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openReader } from '../../src/setup/reader';
import { fake, FakeWorker, start } from './fake-reader';

beforeEach(() => { start(); vi.stubGlobal('Worker', FakeWorker); });
afterEach(() => { vi.unstubAllGlobals(); });
const made = (what: object) => { vi.stubGlobal('Worker', function Worker() { return { terminate() { /* nothing runs */ }, ...what }; }); return openReader(20); };

it('one worker answers every question, and each answer goes to its own question', async () => {
  const reader = openReader();
  const [a, b] = [reader.ask({ screen: new File(['x'], 'A') }), reader.ask({ screen: new File(['x'], 'B') })];
  fake.asked[1]!.answer({ found: [{ point: 'screen', when: 'letters' }] });
  fake.asked[0]!.answer({ problem: 'notText' });
  expect(await a.answer).toEqual({ problem: 'notText' });
  expect(await b.answer).toMatchObject({ found: [{ point: 'screen' }] });
  expect(fake.made).toBe(1);
});
it('a question that is stopped is told to the worker, once', async () => {
  const asking = openReader().ask({ screen: new File(['x'], 'A') });
  asking.stop();
  asking.stop();
  expect(fake.stopped).toHaveLength(1);
  expect(await asking.answer).toHaveProperty('problem');
});
it('answers also when the worker cannot be made, cannot be told, dies or hangs, and never starts a second one', async () => {
  vi.stubGlobal('Worker', function Worker() { throw new Error('not allowed'); });
  expect(await openReader().ask({ folder: [] }).answer).toEqual({ problem: 'noReader' });
  expect(await made({ postMessage() { throw new Error('cannot be copied'); } }).ask({ folder: [] }).answer).toEqual({ problem: 'cannotRead' });
  expect(await made({ postMessage(this: { onerror(): void }) { this.onerror(); } }).ask({ folder: [] }).answer).toEqual({ problem: 'noReader' });
  const hangs = made({ postMessage() { /* never answers */ } });
  expect(await hangs.ask({ folder: [] }).answer).toEqual({ problem: 'noReader' });
  expect(await hangs.ask({ folder: [] }).answer).toEqual({ problem: 'noReader' });
});
