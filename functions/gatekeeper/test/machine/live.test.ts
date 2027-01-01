// The whole way with the real old program. It needs Docker with the image `1994-machine` (machine/build.sh), PostgreSQL 17 and
// `make wasm`: `pnpm --filter gatekeeper test:machine`.
import { afterAll, beforeAll, expect, test } from 'vitest';
import { DoorAnswer, LiveEvent } from '@1994/contract';
import { unpack } from '@1994/lambda/copy';
import { database, type Database } from '../real/walk.ts';
import { here } from './here.ts';

let db: Database;
let h: Awaited<ReturnType<typeof here>>;
beforeAll(async () => { db = await database(); h = await here(db); }, 120_000);
afterAll(async () => { h?.stop(); await db?.stop(); });

/** The customers in the stored file, read here byte by byte and not by our reader: the number and the name of each living row. */
function customers(object: Uint8Array) {
  const { directory, bytes } = unpack(object);
  let at = 0;
  for (const [name, length] of directory) {
    if (name === 'CVBCLIEN.DBF') break;
    at += length;
  }
  const f = Buffer.from(bytes).subarray(at);
  const [rows, start, width] = [f.readUInt32LE(4), f.readUInt16LE(8), f.readUInt16LE(10)];
  return Array.from({ length: rows }, (_, i) => f.subarray(start + i * width, start + (i + 1) * width))
    .filter((r) => r[0] === 0x20).map((r) => [r.subarray(1, 6).toString('latin1').trim(), r.subarray(6, 41).toString('latin1').trim()]);
}

test('one_customer: from the phone of a guest into the file of the old program', async () => {
  const shop = await h.guest();
  const id = await shop.add('SAMPLE, CARLA CAJU');
  const began = Date.now();
  await shop.wake(id);
  const job = await shop.ends(id);
  expect(job).toMatchObject({ state: 'saved', receipt: { changedRowKey: '23', rev: 1 } });
  console.warn(`from the bell to Saved with a cold machine: ${Date.now() - began} ms`);
  const [row] = await shop.find('CAJU');
  expect(row).toMatchObject({ key: '23', rev: 1 });
  const stored = h.c.store.get(`shops/${shop.shopId}/${row!.copy}`)!;
  const all = customers(stored);
  expect(all.length).toBe(23);
  expect(all.at(-1)).toEqual(['23', 'SAMPLE, CARLA CAJU']);
  const program = h.docker('exec', h.made.at(-1)!, 'sha256sum', '/programs/sccv/files/SCCV.EXE').split(' ')[0];
  expect(program).toBe('0fe5dbcfa8dfff4433d4068b765827d23b221192b52e4a0fc316cf003dac1125');

  // The same machine goes on with two more, one after the other, in the order in which they came.
  const two = [await shop.add('SAMPLE, DAVI DAMASCO'), await shop.add('SAMPLE, ELISA ERVA')];
  await shop.wake(two[0]!);
  expect((await Promise.all(two.map((i) => shop.ends(i)))).map((j) => [j.state, j.receipt?.changedRowKey])).toEqual([['saved', '24'], ['saved', '25']]);
  expect(h.made.length).toBe(1);
}, 300_000);

test('an open page sees the old screen while it types, and then Saved', async () => {
  const shop = await h.guest();
  let door = await shop.door();
  for (const until = Date.now() + 60_000; door.status === 202 && Date.now() < until; door = await shop.door()) await new Promise((r) => setTimeout(r, 300));
  const at = DoorAnswer.parse(door.body);
  if (at.source !== 'aws') throw Error(at.source);
  const line = new WebSocket(at.url.replace('wss:', 'ws:'), ['lambda-microvms']);
  const events: LiveEvent[] = [];
  const wrong: unknown[] = [];
  line.onmessage = ({ data }) => {
    // This needs the contract of the branch `lane/rules`: `rightsVersion` and the newer receipt.
    const read = LiveEvent.safeParse(JSON.parse(String(data)));
    if (read.success) events.push(read.data); else wrong.push(JSON.stringify(read.error.issues).slice(0, 300));
  };
  await new Promise((done, no) => { line.onopen = done; line.onerror = no; });
  const id = await shop.add('SAMPLE, IRIS INGA');
  line.send(JSON.stringify({ t: 'look' }));
  await shop.ends(id);
  await new Promise((r) => setTimeout(r, 1500));
  expect(wrong).toEqual([]);
  expect(h.ended).toEqual([]);
  expect(events.map((e) => e.seq)).toEqual(events.map((_, i) => i + 1));
  const states = events.flatMap((e) => (e.t === 'snapshot' ? e.jobs.filter((j) => j.id === id).map((j) => j.state) : []));
  expect(states.filter((s, i) => s !== states[i - 1])).toEqual(['waiting', 'typing', 'checking', 'saved'].slice(-new Set(states).size));
  expect(states.at(-1)).toBe('saved');
  const screens = events.flatMap((e) => (e.t === 'screen' && e.full ? [Buffer.from(e.cells, 'base64').toString('latin1')] : []));
  expect(screens.some((s) => s.includes('SAMPLE, IRIS INGA'))).toBe(true);
  // Box by box while it types, and not only the full form at the end. The letters of one box come faster than we look.
  expect(screens.some((s) => s.includes('SAMPLE, IRIS INGA') && !s.includes('RUA DO EXEMPLO'))).toBe(true);

  const gone = new Promise((done) => { line.onclose = done; });
  const hook = h.docker('port', h.made.at(-1)!, '9000/tcp').split(':').at(-1);
  await fetch(`http://127.0.0.1:${hook}/aws/lambda-microvms/runtime/v1/terminate`, { method: 'POST' });
  await gone;
  expect(events.at(-1)).toMatchObject({ t: 'power', state: 'stopped' });
}, 300_000);

test('reply_lost_after_publish_makes_one_row', async () => {
  const shop = await h.guest();
  const lost = new Map<string, number>();
  const fault = (path: string) => {
    const name = /(claim_next|start_checking|publish|checker|copy|store)/.exec(path)?.[1];
    if (!name || lost.has(name)) return undefined;
    lost.set(name, 1);
    return 'lose the answer' as const;
  };
  h.faults.push(fault);
  const id = await shop.add('SAMPLE, FABIO FIGO');
  await shop.wake(id);
  const job = await shop.ends(id);
  h.faults.length = 0;
  expect([...lost.keys()].sort()).toEqual(['checker', 'claim_next', 'copy', 'publish', 'start_checking', 'store']);
  expect(job).toMatchObject({ state: 'saved', receipt: { changedRowKey: '23', rev: 1 } });
  const found = await shop.find('FIGO');
  expect(found.length).toBe(1);
  expect(customers(h.c.store.get(`shops/${shop.shopId}/${found[0]!.copy}`)!).filter(([, name]) => name === 'SAMPLE, FABIO FIGO').length).toBe(1);
}, 300_000);

test('a machine that dies while it types: the next one saves the entry once', async () => {
  const shop = await h.guest();
  const id = await shop.add('SAMPLE, GILDA GOIABA');
  await shop.wake(id);
  for (const until = Date.now() + 60_000; (await shop.read(id)).state !== 'typing'; await new Promise((r) => setTimeout(r, 50))) {
    if (Date.now() > until) throw Error('it never began to type');
  }
  await new Promise((r) => setTimeout(r, 2000));
  h.docker('kill', h.made.at(-1)!);
  await shop.wake(id);
  expect(await shop.ends(id)).toMatchObject({ state: 'saved', receipt: { changedRowKey: '23', rev: 1 } });
  expect((await shop.find('GOIABA')).length).toBe(1);
}, 300_000);

/** After an entry the old program starts again, so for a moment there is none. There are never two. */
async function oneEmulator() {
  for (const until = Date.now() + 20_000; ; await new Promise((r) => setTimeout(r, 200))) {
    const many = h.docker('exec', h.made.at(-1)!, 'sh', '-c', 'pgrep -u old | wc -l');
    if (Number(many) > 1) throw Error(`${many} emulators`);
    if (many === '1') return;
    if (Date.now() > until) throw Error('no emulator came back');
  }
}

test('only the runner dies: it comes back in the same machine and saves the entry once', async () => {
  const shop = await h.guest();
  const id = await shop.add('SAMPLE, HUGO HORTELA');
  await shop.wake(id);
  for (const until = Date.now() + 60_000; (await shop.read(id)).state !== 'typing'; await new Promise((r) => setTimeout(r, 50))) {
    if (Date.now() > until) throw Error('it never began to type');
  }
  const before = h.made.length;
  h.docker('exec', h.made.at(-1)!, 'pkill', '-KILL', '-x', 'runner');
  expect(await shop.ends(id)).toMatchObject({ state: 'saved', receipt: { changedRowKey: '23', rev: 1 } });
  expect(h.made.length).toBe(before);
  await oneEmulator();
}, 300_000);

test('emulator_cannot_reach_internet_or_secret', async () => {
  await oneEmulator();
  const inside = (command: string) => {
    try { return h.docker('exec', '-u', 'old', h.made.at(-1)!, 'bash', '-c', `${command} && echo reached || echo no`); } catch { return 'no'; }
  };
  const to = (address: string) => inside(`timeout 3 bash -c '</dev/tcp/${address}'`);
  // Our own user gets through to the same place, so a "no" is the wall and not a broken line.
  expect(h.docker('exec', h.made.at(-1)!, 'bash', '-c', "timeout 5 bash -c '</dev/tcp/1.1.1.1/443' && echo reached")).toBe('reached');
  for (const address of ['1.1.1.1/443', '169.254.169.254/80', '127.0.0.1/8080', '127.0.0.1/9000']) expect([address, to(address)]).toEqual([address, 'no']);
  expect(inside('cat /run/runner/orders')).toMatch(/no$/);
  expect(inside('ls /run/runner')).toMatch(/no$/);
  expect(inside('touch /programs/sccv/files/x')).toMatch(/no$/);
  const env = h.docker('exec', '-u', 'old', h.made.at(-1)!, 'bash', '-c', "tr '\\0' '\\n' < /proc/$(pgrep -u old | head -1)/environ | cut -d= -f1 | sort | tr '\\n' ' '");
  expect(env).toBe('HOME PATH SDL_AUDIODRIVER SDL_VIDEODRIVER TZ');
}, 60_000);
