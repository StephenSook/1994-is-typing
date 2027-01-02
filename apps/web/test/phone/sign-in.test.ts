// The number that tells two phones of one person apart: docs/plan/PLAN.md, Q6, and docs/plan/DATABASE.md, point 73.
import { customer } from '../../src/app/programs/sccv';
import { typed } from '../../src/app/tabStore';
import { typedNow } from '../../src/app/typed';
import { beforeEach, expect, it, vi } from 'vitest';
import { DoorRequest, GuestShop } from '@1994/contract';
import { forgetBrowser } from '../../src/app/forget';
import { backend } from '../../src/phone/backend';
import { signIn } from '../../src/phone/signIn';
import { add, recorded, snapshot } from './recorded';

const guest = GuestShop.parse(recorded('requests/guest-shop'));
const visitor = DoorRequest.parse(recorded('requests/door'));
const member = { contract: visitor.contract, shopId: visitor.shopId };
const job = { ...snapshot.jobs.find((j) => j.id === add.id)!, shopId: add.shopId, rightsVersion: 1 };
/** The form that the database reads: lane/checker, migrations/20270101220000_which_phone.sql. */
const FORM = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

interface Went { url: string; number: string | null; rest: string }
/** Each request that leaves the page, to the database through the real library and to the Gatekeeper. */
function wire(session: DoorRequest | undefined, answer: (url: string) => Response | Error = (url) => Response.json(url.includes('/rpc/') ? job : recorded('requests/wake-answer'))) {
  const went: Went[] = [];
  const send = async (url: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    const number = headers.get('x-sign-in');
    headers.delete('x-sign-in');
    went.push({ url: String(url), number, rest: JSON.stringify([...headers]) + String(init?.body ?? '') });
    const said = answer(String(url));
    if (said instanceof Error) throw said;
    return said;
  };
  vi.spyOn(globalThis, 'fetch').mockImplementation(send);
  return { went, api: backend({ gate: 'https://gate.example.org', url: 'https://db.example.org', publishableKey: 'hpk_v1.local', request: send, session }) };
}
/** One question to the database, whose answer rings the Gatekeeper by itself, and one to the Gatekeeper with a body and one without. */
const askAll = async (api: ReturnType<typeof wire>['api']) => {
  await api.readJob(add.id).catch(() => undefined);
  await api.wake().catch(() => undefined);
  await api.cutStatus('0f9a7c1e-1b52-4c0c-8f0e-2b9d5c6a7e11').catch(() => undefined);
};
const numbers = (went: Went[]) => went.map((w) => w.number);

beforeEach(() => { vi.restoreAllMocks(); localStorage.clear(); });

it('a signed-in person: each call to the database and to the Gatekeeper carries the same number, in the form that the database reads', async () => {
  expect(signIn.begin()).toBe(true);
  const { went, api } = wire(member);
  await askAll(api);
  expect(went.filter((w) => w.url.includes('/rpc/')).length).toBeGreaterThan(0);
  expect(went.filter((w) => w.url.startsWith('https://gate.')).length).toBe(3);
  expect(numbers(went).every((n) => FORM.test(n ?? ''))).toBe(true);
  expect(new Set(numbers(went)).size).toBe(1);
});

it('a guest sends nothing: not without a number, and not in a guest shop or on the way into one while a number is here', async () => {
  const open = (url: string) => Response.json(/open_guest|join_guest/.test(url) ? guest : url.includes('/rpc/') ? job : recorded('requests/wake-answer'));
  for (const begun of [false, true]) {
    if (begun) signIn.begin();
    const { went, api } = wire(visitor, open);
    await askAll(api);
    await api.joinGuestShop('one-use');
    const first = wire(undefined, open);
    await first.api.openGuestShop();
    await askAll(first.api);
    expect(went.length).toBeGreaterThan(3);
    expect(first.went.length).toBeGreaterThan(3);
    expect([...numbers(went), ...numbers(first.went)].every((n) => n === null)).toBe(true);
  }
});

it('a person without a number asks all the same, and sends none', async () => {
  const { went, api } = wire(member);
  await askAll(api);
  expect(numbers(went)).toEqual([null, null, null, null]);
});

it('after signing out it is gone, also for a page that is open, and a new sign-in gets a new one', async () => {
  signIn.begin();
  const first = signIn.number();
  const { went, api } = wire(member);
  await api.wake();
  signIn.end();
  await api.wake();
  signIn.begin();
  await api.wake();
  expect(numbers(went).slice(0, 2)).toEqual([first, null]);
  expect(went[2]!.number).toMatch(FORM);
  expect(went[2]!.number).not.toBe(first);
});

it('signing in again without signing out first gives a new one too', () => {
  signIn.begin();
  const first = signIn.number();
  signIn.begin();
  expect(signIn.number()).not.toBe(first);
});

it('two tabs of one sign-in share it, and it goes in all of them at once', async () => {
  signIn.begin();
  // Another tab is another copy of the script over the same storage.
  vi.resetModules();
  const { signIn: other } = await import('../../src/phone/signIn');
  expect(other).not.toBe(signIn);
  expect(other.number()).toBe(signIn.number());
  expect(other.number()).toMatch(FORM);
  other.end();
  expect(signIn.number()).toBeUndefined();
});

it('"Forget everything" takes it away', async () => {
  signIn.begin();
  vi.stubGlobal('indexedDB', { databases: async () => [] });
  await forgetBrowser([]);
  vi.unstubAllGlobals();
  expect(signIn.number()).toBeUndefined();
});

it('the storage is closed or full: nothing is sent, all else works, and no number of an earlier sign-in is taken for this one', async () => {
  signIn.begin();
  const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
  expect(signIn.begin()).toBe(false);
  expect(signIn.number()).toBeUndefined();
  // Some browsers say yes and keep nothing.
  full.mockImplementation(() => undefined);
  expect(signIn.begin()).toBe(false);
  const closed = () => { throw new DOMException('closed', 'SecurityError'); };
  for (const name of ['getItem', 'setItem', 'removeItem'] as const) vi.spyOn(Storage.prototype, name).mockImplementation(closed);
  expect(signIn.begin()).toBe(false);
  signIn.end();
  const { went, api } = wire(member);
  expect(await api.readJob(add.id)).toMatchObject({ id: add.id });
  await api.wake();
  expect(numbers(went)).toEqual([null, null, null]);
});

it('something else under its name in the storage is not sent', () => {
  signIn.begin();
  const at = Object.keys(localStorage).find((k) => localStorage.getItem(k) === signIn.number())!;
  for (const text of ['', 'x', signIn.number()!.toUpperCase(), `${signIn.number()}\n`, `${signIn.number()} `]) { localStorage.setItem(at, text); expect(signIn.number()).toBeUndefined(); }
});

it('it stands in no address, no body, no other header, no error and no log', async () => {
  const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((name) => vi.spyOn(console, name).mockImplementation(() => undefined));
  signIn.begin();
  const number = signIn.number()!;
  const errors: unknown[] = [];
  const all = (error: unknown) => { for (let e = error; e; e = (e as Error).cause) errors.push([String(e), (e as Error).stack, JSON.stringify(e)]); };
  for (const answer of [() => Response.json({ message: 'no', code: 'P0001', details: 'no_such_shop' }, { status: 404 }), () => new TypeError('Failed to fetch')]) {
    const { went, api } = wire(member, answer);
    for (const ask of [() => api.readJob(add.id), () => api.wake(), () => api.door()]) await ask().then(() => { throw Error('It had to fail'); }, all);
    expect(numbers(went)).toContain(number);
    for (const { url, rest } of went) expect(url + rest).not.toContain(number);
  }
  expect(errors.length).toBeGreaterThanOrEqual(6);
  expect(JSON.stringify(errors)).not.toContain('It had to fail');
  expect(JSON.stringify(errors)).not.toContain(number);
  expect(JSON.stringify(logs.map((l) => l.mock.calls))).not.toContain(number);
});

it.each(['end', 'begin'] as const)('%s: what the person before typed is forgotten with their sign-in, kept or not', (step) => {
  const draft = { values: { name: 'Ann Lee' }, unsure: [] };
  const type = () => typedNow(draft, customer, customer.fields, {} as never);
  type();
  typed.keep();
  expect(JSON.stringify({ ...sessionStorage }), 'the test can see it').toContain('Ann Lee');
  signIn[step]();
  expect(JSON.stringify({ ...sessionStorage })).not.toContain('Ann Lee');
  // A page that breaks right after it has nothing to write back.
  typed.keep();
  expect(JSON.stringify({ ...sessionStorage })).not.toContain('Ann Lee');
});
