import { CONTRACT_VERSION, DoorRequest, WakeRequest, type DoorAnswer, type WakeAnswer } from '@1994/contract';
import type { Call, Shown } from '@1994/lambda/database';
import { oneMachine, type Helpers } from '@1994/lambda/shop';
import { PORT } from '@1994/lambda/machines';
import { sign, ticketKey, type Ticket } from '@1994/lambda/ticket';
import { answer, json, Stop, type WebAnswer, type WebEvent } from '@1994/lambda/web';
import { z } from 'zod';

export interface Links {
  read(object: string, version: string | null): Promise<string>;
  /** Only a new object: AWS refuses the second one with 412. */
  write(object: string): Promise<{ url: string; headers: Record<string, string> }>;
}
export interface Tools extends Helpers {
  /** Asks the database as the visitor, with what the visitor showed. */
  visitor: (shown?: Shown) => Call;
  links: Links;
}

/** `may_open`. */
interface MayOpen {
  shopId: string; role: 'owner' | 'staff' | 'guest'; rightsVersion: number; session: string; kind: 'guest' | 'shop'; place: 'cloud' | 'old_pc'; sees: Ticket['sees']; endsAt?: string; work: boolean;
}

/** A page asks again after this long. A machine is there after about 4 seconds (spike 2b). */
const AGAIN = 2;
const FULL_AGAIN = 20;
/** AWS gives a key for 60 minutes at most. */
const KEY_MINUTES = 60;
const MOST = 8 * 1024;

function read<T>(schema: z.ZodType<T>, event: WebEvent): T {
  const got = schema.safeParse(json(event, MOST));
  if (!got.success) throw new Stop(400, 'not_a_request');
  return got.data;
}

function enter(tools: Tools, event: WebEvent, shopId: string, credential?: string): Promise<MayOpen> {
  return tools.visitor({ bearer: event.headers?.authorization, signIn: event.headers?.['x-sign-in'] })('may_open', { shop_id: shopId, ...(credential && { guest_credential: credential }) }) as Promise<MayOpen>;
}

async function door(event: WebEvent, tools: Tools): Promise<WebAnswer> {
  const say = (status: number, body: DoorAnswer) => answer(status, body);
  const body = json(event, MOST);
  // Looked at first: the rest of a request from an older page can have another form.
  const contract = (body as { contract?: unknown } | null)?.contract;
  if (typeof contract === 'number' && contract < CONTRACT_VERSION) return say(426, { source: 'old_app' });
  const { shopId, guestCredential } = read(DoorRequest, event);
  const may = await enter(tools, event, shopId, guestCredential);
  if (may.place === 'old_pc') return say(200, { source: 'old_pc' });

  const machine = await oneMachine(may.shopId, tools);
  if (machine.state === 'starting') return say(202, { source: 'starting', waitingFor: 'machine', retryAfterSeconds: AGAIN });
  if (machine.state === 'full') {
    return may.kind === 'guest' ? say(503, { source: 'practice', reason: 'full' }) : say(202, { source: 'wait', retryAfterSeconds: FULL_AGAIN });
  }
  const now = (tools.now ?? Date.now)();
  const until = Math.min(now + KEY_MINUTES * 60_000, may.endsAt ? Date.parse(may.endsAt) : Infinity);
  const token = await tools.machines.key(machine.id, Math.max(1, Math.ceil((until - now) / 60_000)));
  const ticket = sign(ticketKey(await tools.key(), machine.reservationId), { session: may.session, rightsVersion: may.rightsVersion, sees: may.sees, until });
  return say(200, {
    source: 'aws', url: `wss://${machine.url.replace(/^https:\/\//, '').replace(/\/$/, '')}/live?ticket=${ticket}`, token, port: PORT, sees: may.sees, endsAt: new Date(until).toISOString(),
  });
}

async function wake(event: WebEvent, tools: Tools): Promise<WebAnswer> {
  const say = (body: WakeAnswer) => answer(200, body);
  const { shopId, guestCredential } = read(WakeRequest, event);
  const may = await enter(tools, event, shopId, guestCredential);
  // Nothing to do in the cloud: the shop types on its own computer, or somebody has done it already.
  if (may.place === 'old_pc') return say({ state: 'off' });
  if (!may.work) return say({ state: 'on' });
  const machine = await oneMachine(may.shopId, tools);
  if (machine.state === 'full') return say({ state: 'wait' });
  if (machine.state === 'starting') return say({ state: 'starting' });
  await tools.machines.look(machine);
  return say({ state: 'on' });
}

/** A machine has no key of AWS. It shows the secret of its shop, and gets an address that is good for one file and a few minutes. */
const machine = { shopId: z.uuid(), fence: z.int().min(1), secret: z.string().regex(/^[0-9a-f]{64}$/), runner: z.int().min(1) };
export const CopyRequest = z.union([
  z.strictObject({ ...machine, read: z.string().min(1).max(300) }),
  z.strictObject({ ...machine, write: z.string().regex(/^[0-9a-f]{64}$/) }),
]);

async function copy(event: WebEvent, tools: Tools): Promise<WebAnswer> {
  const asked = read(CopyRequest, event);
  const { object, objectVersion } = (await tools.call('machine_copy', {
    shop_id: asked.shopId, fence: asked.fence, secret: asked.secret, runner: asked.runner, caller_key: await tools.key(),
    ...('read' in asked ? { object: asked.read } : { new_sha: asked.write }),
  })) as { object: string; objectVersion: string | null };
  return answer(200, 'read' in asked ? { url: await tools.links.read(object, objectVersion) } : await tools.links.write(object));
}

const PATHS: Record<string, (event: WebEvent, tools: Tools) => Promise<WebAnswer>> = { '/door': door, '/wake': wake, '/copy': copy };

export async function work(event: WebEvent, tools: Tools): Promise<WebAnswer> {
  const path = (event.rawPath ?? '').replace(/^\/gate(?=\/)/, '');
  const go = Object.hasOwn(PATHS, path) ? PATHS[path] : undefined;
  if (!go) throw new Stop(404, 'not_found');
  if (event.requestContext?.http?.method !== 'POST') throw new Stop(405, 'post_only');
  return go(event, tools);
}
