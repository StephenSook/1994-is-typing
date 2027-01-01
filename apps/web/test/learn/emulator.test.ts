// The old computer takes a moment to load. A person may press Pause, or hide the page, in just that moment.
import { afterAll, beforeEach, expect, it } from 'vitest';
import { Emulator, type Power } from '../../src/learn/emulator';

const world = globalThis as unknown as { fakeEngine: (own: { postMessage: (name: string) => void }) => Promise<object>; postMessage: unknown };
const pagePost = world.postMessage;
afterAll(() => { world.postMessage = pagePost; });

/** Stands in for js-dos: it writes down what it is told, and it is only there when `load` is called. */
let told: string[] = [];
let load = () => {};
beforeEach(() => {
  told = [];
  const loaded = new Promise<void>((done) => { load = done; });
  world.fakeEngine = async ({ postMessage }) => {
    await loaded;
    return {
      FS: { mkdirTree() {}, writeFile() {} },
      callMain() { postMessage('ws-ready'); },
      messageHandler({ data }: { data: { name: string } }) { told.push(data.name); },
    };
  };
});
const power = { engine: 'data:text/javascript,define([], () => (own) => globalThis.fakeEngine(own));', wasm: {} } as unknown as Power;
const start = (e: Emulator) => e.start(power, [], ['BOOK'], '12-31-1994');

it('a pause while the old computer still loads waits until it runs', async () => {
  const e = new Emulator();
  const on = start(e);
  e.pause();
  load();
  await on;
  expect(told).toEqual(['wc-run', 'wc-pause']);
  e.resume();
  expect(told).toEqual(['wc-run', 'wc-pause', 'wc-resume']);
});

it('a pause that is over before the old computer runs stops nothing', async () => {
  const e = new Emulator();
  const on = start(e);
  e.pause();
  e.resume();
  load();
  await on;
  expect(told).toEqual(['wc-run']);
});

it('a pause while it runs reaches it at once, and only once', async () => {
  const e = new Emulator();
  load();
  await start(e);
  e.pause();
  e.pause();
  expect(told).toEqual(['wc-run', 'wc-pause']);
});

it('a file that is no program ends the start, and nobody waits for ever', async () => {
  world.fakeEngine = (own) => new Promise(() => { (own as unknown as { instantiateWasm: (i: object, done: () => void) => void }).instantiateWasm({}, () => {}); });
  const page = new TextEncoder().encode('<!doctype html>');
  await expect(new Emulator().start({ ...power, wasm: page }, [], ['BOOK'], '12-31-1994')).rejects.toThrow();
});

it('an engine that gives up ends the start, before it is there and after', async () => {
  type Own = { onAbort: (why: string) => void };
  world.fakeEngine = (own) => new Promise(() => { (own as unknown as Own).onAbort('no memory'); });
  await expect(new Emulator().start(power, [], ['BOOK'], '12-31-1994')).rejects.toThrow('no memory');
  world.fakeEngine = (own) => Promise.resolve({ callMain() { (own as unknown as Own).onAbort('no memory'); } });
  await expect(new Emulator().start(power, [], ['BOOK'], '12-31-1994')).rejects.toThrow('no memory');
});
