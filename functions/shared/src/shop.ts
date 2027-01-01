import { createHash, randomBytes } from 'node:crypto';
import type { Call } from './database.ts';
import { NoRoom, type Machines, type Started } from './machines.ts';
import { setting } from './secret.ts';
import { ticketKey } from './ticket.ts';
import { Stop } from './web.ts';

/** `reserve_machine`. */
interface Reserved {
  over?: true;
  reservationId: string;
  fence: number;
  state: 'reserved' | 'starting' | 'ready' | 'stopping';
  mustStart: boolean;
  look: boolean;
  machineId?: string;
  url?: string;
  endsAt?: string;
}
export type Now =
  | { state: 'ready'; reservationId: string; id: string; url: string; look: boolean }
  | { state: 'starting' }
  | { state: 'full' };

/** What every machine gets, whatever its shop is. The names of the settings are in `functions/template.yaml`. */
export interface House { backend: string; publishableKey: string; gate: string; checker: string }
// AWS writes the address of a function with a slash at the end, and every path begins with one.
const bare = (url: string) => url.replace(/\/+$/, '');
export const house = (gate: string): House => ({ backend: setting('BACKEND_URL'), publishableKey: setting('BACKEND_KEY'), gate: bare(gate), checker: bare(setting('CHECKER_URL')) });
export interface Helpers { call: Call; machines: Machines; key: () => Promise<string>; house: House; now?: () => number; pause?: (ms: number) => Promise<unknown> }

/** AWS ends a machine after 8 hours at the latest. */
const LONGEST = 8 * 60 * 60;

/** An answer can be lost after the other side has done the work. Only for calls that do the same thing once, however often they come. */
async function untilHeard<T>(go: () => Promise<T>, pause: (ms: number) => Promise<unknown>): Promise<T> {
  for (let n = 1; ; n++) {
    try {
      return await go();
    } catch (e) {
      if (n === 3 || e instanceof NoRoom) throw e;
      await pause(200 * n);
    }
  }
}
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** One machine for each shop, however many ask. The database gives out the number, and only one caller hears `mustStart`. */
export async function oneMachine(shopId: string, { call, machines, key, house, now = Date.now, pause = sleep }: Helpers): Promise<Now> {
  const caller_key = await key();
  // The second round is for a machine that the database still counts and that AWS has ended.
  for (let round = 0; round < 2; round++) {
    const secret = randomBytes(32).toString('hex');
    const r = (await call('reserve_machine', { shop_id: shopId, secret_hash: createHash('sha256').update(secret).digest('hex'), caller_key })) as Reserved;
    if (r.over) throw new Stop(410, 'gone');
    if (r.mustStart) {
      const left = r.endsAt ? Math.ceil((Date.parse(r.endsAt) - now()) / 1000) + 60 : LONGEST;
      const payload = { shopId, fence: r.fence, secret, reservationId: r.reservationId, ticketKey: ticketKey(caller_key, r.reservationId), ...house };
      let started: Started;
      try {
        // The same number, payload and time again give the machine that AWS may have started already.
        started = await untilHeard(() => machines.run(r.reservationId, payload, Math.min(LONGEST, Math.max(60, left))), pause);
      } catch (e) {
        // Else the next caller waits until the time for a start is over. Nothing was typed, so nothing is counted.
        await call('machine_lost', { reservation_id: r.reservationId, caller_key });
        if (e instanceof NoRoom) return { state: 'full' };
        throw e;
      }
      let keep;
      try {
        ({ keep } = (await untilHeard(() => call('machine_started', { reservation_id: r.reservationId, machine_id: started.id, url: started.url, caller_key }), pause)) as { keep: boolean });
      } catch (e) {
        // Nobody would ever find this machine again, and it would cost money until its time is over.
        await machines.stop(started.id);
        await call('machine_lost', { reservation_id: r.reservationId, caller_key });
        throw e;
      }
      // It took so long that somebody else has the shop now.
      if (!keep) await machines.stop(started.id);
      return { state: 'starting' };
    }
    if (!r.machineId || !r.url) return { state: 'starting' };
    if (await machines.alive(r.machineId)) {
      return r.state === 'ready' ? { state: 'ready', reservationId: r.reservationId, id: r.machineId, url: r.url, look: r.look } : { state: 'starting' };
    }
    // A dead machine cannot say so itself.
    await call('machine_lost', { reservation_id: r.reservationId, caller_key });
  }
  return { state: 'starting' };
}
