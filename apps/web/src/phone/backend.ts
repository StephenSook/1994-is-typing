import { createClient } from '@aws-amplifygen3/backend-client-js';
import {
  CloudJob, CONTRACT_VERSION, CutAnswer, CutRequest, CutStatus, DoorAnswer, DoorRequest,
  GuestShop, PreviewAnswer, RecordRow, WakeAnswer, WakeRequest, type JobKind,
} from '@1994/contract';
import { cloudAnswer, draftOf, UnclearAnswer } from './answer';
import { limited } from './limit';
import { signIn } from './signIn';

/** `number` = the one of the sign-in, for a person who has one. */
type Rpc = (name: string, args: Record<string, unknown>, number?: string) =>
  PromiseLike<{ data: unknown; error: { code?: string; details?: string } | null; status?: number }>;

type Config = {
  gate: string;
  session?: DoorRequest;
  request?: (url: string, init: RequestInit) => Promise<Response>;
  onWakeError?: (error: unknown) => void;
} & ({ url: string; publishableKey: string; rpc?: never } | { rpc: Rpc });

/** The shop never cuts a list. With more than these it asks for a longer word. */
const MOST_ROWS = 50;
/** The only place where the number of a sign-in stands: never in an address, a body or an error. */
const SIGN_IN = 'x-sign-in';
const DOOR_STATUS = { aws: 200, old_pc: 200, starting: 202, wait: 202, old_app: 426, practice: 503 };

function database(config: Config): Rpc {
  if (config.rpc) return config.rpc;
  const client = createClient(config.url, config.publishableKey, { global: { fetch: async (input, init) => limited(await fetch(input, init)) } });
  return (name, args, number) => (number ? client.rpc(name, args).setHeader(SIGN_IN, number) : client.rpc(name, args));
}

export function backend(config: Config) {
  const rpc = database(config);
  let session = config.session && DoorRequest.parse(config.session);
  const request = config.request ?? fetch;
  const gate = config.gate.replace(/\/$/, '');
  const wakes = new Map<string, Promise<WakeAnswer>>();
  const retries = new Map<string, ReturnType<typeof setTimeout>>();
  let wakeGeneration = 0;
  let opening = 0;

  function stopWakes() {
    wakeGeneration++;
    for (const timer of retries.values()) clearTimeout(timer);
    retries.clear();
    wakes.clear();
  }

  function current() {
    if (!session) throw Error('Open a shop first');
    return session;
  }

  /** Who is asking. The door also needs the contract number, the other calls do not. */
  function who() {
    const { shopId, guestCredential } = current();
    return { shopId, guestCredential };
  }

  /** Read anew for each call, because the person can sign out in another tab. A guest has a credential, and needs no number. */
  const numberNow = () => (current().guestCredential ? undefined : signIn.number());

  async function call(name: string, args: Record<string, unknown>) {
    let number: string | undefined;
    // These two are asked by somebody who has no shop yet, or who leaves the one there is. Every other question names its shop.
    if (name !== 'open_guest_shop' && name !== 'join_guest_shop') {
      const { shopId, guestCredential } = current();
      args = { shop_id: shopId, ...args, ...(guestCredential && { guest_credential: guestCredential }) };
      number = numberNow();
    }
    const { data, error, status } = await (number ? rpc(name, args, number) : rpc(name, args));
    // A truncated success body reaches us as an SDK error with the original HTTP status.
    if (error && !error.code && status && status >= 200 && status < 300) throw new UnclearAnswer('Invalid database answer');
    if (error) throw Object.assign(Error('Database request failed'), { code: error.code, status, details: error.details });
    return data;
  }

  async function gateCall(path: string, body?: unknown) {
    const headers = new Headers();
    if (body) headers.set('Content-Type', 'application/json');
    else if (current().guestCredential) headers.set('X-Guest-Credential', current().guestCredential!);
    const number = numberNow();
    if (number) headers.set(SIGN_IN, number);
    const response = await limited(await request(gate + path, {
      method: body ? 'POST' : 'GET', headers, body: JSON.stringify(body),
      credentials: 'include', cache: 'no-store', redirect: 'error',
    }));
    if (!response.ok && !(path === '/door' && [426, 503].includes(response.status))) {
      throw Object.assign(Error('Gatekeeper request failed'), { status: response.status });
    }
    return response;
  }

  function sendWake(jobId?: string, delay = 1000): Promise<WakeAnswer> {
    const body = WakeRequest.parse({ ...who(), jobId });
    const pending = jobId && wakes.get(jobId);
    if (pending) return pending;
    const generation = wakeGeneration;
    if (jobId) {
      clearTimeout(retries.get(jobId));
      retries.delete(jobId);
    }
    const sent = gateCall('/wake', body).then(async r => WakeAnswer.parse(await r.json())).catch(error => {
      if (generation !== wakeGeneration) throw error;
      if (jobId && wakes.get(jobId) === sent) {
        wakes.delete(jobId);
        if (!error.status || error.status >= 500 || error.status === 429) {
          const timer = setTimeout(() => {
            if (retries.get(jobId) !== timer || generation !== wakeGeneration) return;
            retries.delete(jobId);
            void sendWake(jobId, Math.min(60000, delay * 2)).catch(() => undefined);
          }, delay);
          retries.set(jobId, timer);
        }
      }
      config.onWakeError?.(error);
      throw error;
    });
    if (jobId) wakes.set(jobId, sent);
    return sent;
  }

  async function job(name: string, args: Record<string, unknown>, id: string, kind?: JobKind, draftId?: string) {
    const generation = wakeGeneration;
    const { shopId } = current();
    const answer = cloudAnswer(await call(name, args), { id, kind, shopId, draftId });
    // A failed wake must not put an accepted job back on the phone. A job whose first answer
    // was lost is only seen here by reading it back, and it needs the machine just as much.
    if (generation === wakeGeneration && answer.state === 'waiting') void sendWake(answer.id).catch(() => undefined);
    return answer;
  }

  return {
    async openGuestShop() {
      const attempt = ++opening;
      const guest = GuestShop.parse(await call('open_guest_shop', {}));
      if (attempt !== opening) throw Error('Another shop was requested');
      stopWakes();
      session = { contract: CONTRACT_VERSION, shopId: guest.shopId, guestCredential: guest.guestCredential };
      return guest;
    },
    /** The shop that every question is about from here on. */
    enter(shop: GuestShop) {
      if (session?.shopId === shop.shopId) return;
      stopWakes();
      session = { contract: CONTRACT_VERSION, shopId: shop.shopId, guestCredential: shop.guestCredential };
    },
    /** Uses an invitation up. The shop that this phone was in hears nothing of it. */
    async joinGuestShop(invitation: string) {
      return GuestShop.parse(await call('join_guest_shop', { invitation }));
    },
    async addJob(body: CloudJob) {
      const value = CloudJob.parse(body);
      if (value.shopId !== current().shopId) throw Error('Wrong shop');
      return job('add_job', { job: value }, value.id, value.kind, draftOf(value));
    },
    async readJob(id: string, shopId = current().shopId) {
      if (shopId !== current().shopId) throw Error('Wrong shop');
      return job('read_job', { shop_id: shopId, job_id: id }, id);
    },
    async findRecords(formId: string, query: string) {
      const rows = RecordRow.array().max(MOST_ROWS).parse(await call('find_records', { form_id: formId, query }));
      if (rows.some(row => row.formId !== formId)) throw Error('Wrong form');
      return rows;
    },
    async door() {
      const shop = current();
      const response = await gateCall('/door', shop);
      const answer = DoorAnswer.parse(await response.json());
      if (response.status !== DOOR_STATUS[answer.source] || (answer.source === 'practice' && !shop.guestCredential)) throw Error('Unexpected door answer');
      return answer;
    },
    wake: (jobId?: string) => sendWake(jobId),
    stopWakes,
    async cut(when: CutRequest['when'], jobId?: string) {
      const request = CutRequest.parse({ ...who(), when, jobId });
      return CutAnswer.parse(await (await gateCall('/cut', request)).json());
    },
    async cutStatus(cutId: string) {
      const response = await gateCall('/cut/' + CutAnswer.shape.cutId.parse(cutId));
      const result = CutStatus.parse(await response.json());
      if (result.cutId !== cutId) throw Error('Wrong cut');
      return result;
    },
    takeKeyboard(id: string) {
      return job('take_keyboard', { shop_id: current().shopId, request_id: id }, id, 'desk');
    },
    requestUndo(id: string, previewId: string) {
      return job('request_undo', { shop_id: current().shopId, request_id: id, preview_id: previewId }, id, 'undo');
    },
    /** One question. Null: a machine has to make the preview first. */
    async previewUndo(target: string, head: number) {
      const answer = PreviewAnswer.parse(await call('preview_undo', { shop_id: current().shopId, target_job_id: target, expected_head: head }));
      if (!answer || 'state' in answer) return null;
      if (answer.expectedHead !== head || answer.targetJobId !== target) throw Error('Wrong preview');
      return answer;
    },
    restoreCopy(id: string, rev: number, head: number) {
      return job('restore_copy', { shop_id: current().shopId, request_id: id, rev, expected_head: head }, id, 'restore');
    },
  };
}

export type Backend = ReturnType<typeof backend>;
