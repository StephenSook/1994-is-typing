import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import type { WebAnswer, WebEvent } from '@1994/lambda/web';
import { CONTRACT_VERSION, DoorAnswer } from '@1994/contract';
import { pack, unpack } from '@1994/lambda/copy';
import { asService, asVisitor } from '@1994/lambda/database';
import type { Machines } from '@1994/lambda/machines';
import { guarded } from '@1994/lambda/web';
import type { Rust } from '../../../checker/src/judge.ts';
import { work as check } from '../../../checker/src/work.ts';
import { machineDays, savedCustomer } from '../../../checker/test/saved.ts';
import { work, type Tools } from '../../src/work.ts';

interface At { url: string; publicKey: string; gatekeeper: string; checker: string; sha: string; object: string }

/** The real tables behind a stand-in for the Data API, or behind Amplify's own one on this computer (functions/stack.sh). */
export async function database() {
  // An empty one is a mistake, and must not quietly test the stand-in.
  if (process.env.STACK !== undefined) {
    // It takes every signature, so these open nothing.
    Object.assign(process.env, { AWS_ACCESS_KEY_ID: 'local', AWS_SECRET_ACCESS_KEY: 'local', AWS_REGION: 'us-east-1' });
    return { ...(JSON.parse(process.env.STACK) as At), stop: async () => undefined as unknown };
  }
  const run = spawn('python3', ['-B', fileURLToPath(new URL('../../../../tests/sql/api.py', import.meta.url))], { stdio: ['pipe', 'pipe', 'inherit'] });
  const first = await createInterface({ input: run.stdout })[Symbol.asyncIterator]().next();
  if (first.done) throw Error('the database did not start');
  const at = JSON.parse(first.value) as Omit<At, 'publicKey'>;
  return { ...at, publicKey: 'public', stop: () => new Promise<unknown>((done) => { run.once('exit', done); run.stdin.end(); }) };
}
export type Database = Awaited<ReturnType<typeof database>>;

/** AWS on this computer: a map for the store, and a list for the machines. A signed address is the name of the object. */
export function cloud(db: Database, rust: Rust) {
  const store = new Map<string, Uint8Array>();
  const started: Record<string, unknown>[] = [];
  const rung: string[] = [];
  const machines: Machines = {
    run: async (number, payload) => { started.push(payload as Record<string, unknown>); return { id: `vm-${number}`, url: 'machine.example' }; },
    alive: async () => true, stop: async () => undefined, key: async () => 'a key of AWS', look: async ({ id }) => { rung.push(id); },
  };
  const tools: Tools = {
    machines, call: asService(db.url), visitor: (bearer) => asVisitor(db.url, db.publicKey, bearer), key: async () => db.gatekeeper,
    house: { backend: db.url, publishableKey: db.publicKey, gate: 'https://gate.example', checker: 'https://checker.example' },
    links: { read: async (object) => object, write: async (object) => ({ url: object, headers: { 'if-none-match': '*' } }) },
  };
  const post = async (go: (event: WebEvent) => Promise<WebAnswer>, rawPath: string, body: unknown) => {
    const r = await guarded(() => go({ rawPath, body: JSON.stringify(body), requestContext: { http: { method: 'POST' } } }));
    return { status: r.statusCode, body: JSON.parse(r.body) };
  };
  return {
    store, started, rung, tools, visitor: asVisitor(db.url, db.publicKey),
    gate: (path: string, body: unknown) => post((e) => work(e, tools), path, body),
    checker: (body: unknown) => post((e) => check(e, {
      rust, call: asService(db.url), key: async () => db.checker,
      read: async (object, version) => { const f = store.get(object); return f ? { ...unpack(f), object, version: version ?? 'v1' } : null; },
    }), '/', body),
  };
}

/** What a phone sends: without the group, which the form fixes. */
const asSent = (all: Record<string, string>) => { const { group: _, ...rest } = all; return rest; };

/** One customer, from the phone of a guest into the head of the shop. Only the old program is missing: its book was saved earlier. */
export async function walk(db: Database, rust: Rust) {
  const save = savedCustomer();
  const c = cloud(db, rust);
  c.store.set(db.object, pack(save.before));

  const guest = (await c.visitor('open_guest_shop', {})) as { shopId: string; guestCredential: string };
  const who = { shopId: guest.shopId, guestCredential: guest.guestCredential };
  if (save.held.request.kind !== 'add') throw Error('an add');
  const request = { ...save.held.request, shopId: guest.shopId, values: asSent(save.held.request.values) };
  const id = request.id;
  const sent = await c.visitor('add_job', { job: request, guest_credential: guest.guestCredential });

  const door = { contract: CONTRACT_VERSION, ...who };
  const doors = await Promise.all([c.gate('/door', door), c.gate('/door', door), c.gate('/wake', { ...who, jobId: id })]);
  const me = c.started[0] as { shopId: string; fence: number; secret: string; reservationId: string };
  const ours = { shop_id: me.shopId, fence: me.fence, secret: me.secret, runner: 1 };
  const claims = { shopId: me.shopId, fence: me.fence, secret: me.secret, runner: 1 };

  // The machine, with nothing but what it got at its start.
  const head = (await c.visitor('read_head', ours)) as Record<string, unknown>;
  const begin = await c.gate('/copy', { ...claims, read: db.object });
  const loaded = unpack(c.store.get(begin.body.url)!);
  await c.visitor('machine_ready', { ...ours, reservation_id: me.reservationId, loaded_rev: 0, loaded_sha: db.sha, manifest_version: save.held.manifest.version });
  const open = DoorAnswer.parse((await c.gate('/door', door)).body);
  const job = (await c.visitor('claim_next', { ...ours, here: [] })) as { jobId: string; attempt: number; parentRev: number };
  const turn = { ...ours, job_id: job.jobId, attempt: job.attempt };
  await c.visitor('start_checking', turn);
  const draft = { ...save.draft, jobId: id };
  const early = await c.checker({ ...claims, jobId: id, attempt: job.attempt, draft, evidence: null, machineDays });
  const place = await c.gate('/copy', { ...claims, write: draft.sha });
  c.store.set(place.body.url, pack(save.after));
  const checked = await c.checker({ ...claims, jobId: id, attempt: job.attempt, draft, evidence: null, machineDays });
  const publish = () => c.visitor('publish', { ...turn, parent_rev: job.parentRev, sha: draft.sha, receipt_draft: checked.body.receipt ?? draft });
  const read = () => c.visitor('read_job', { job_id: id, guest_credential: guest.guestCredential }) as Promise<Record<string, unknown>>;
  const find = (query: string) => c.visitor('find_records', { shop_id: guest.shopId, form_id: request.formId, query, guest_credential: guest.guestCredential });
  return { c, guest, request, sent, doors, head, loaded, open, job, early, place, checked, publish, read, find, draft };
}
