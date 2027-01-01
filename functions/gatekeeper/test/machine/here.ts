import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { CONTRACT_VERSION } from '@1994/contract';
import { pack } from '@1994/lambda/copy';
import { asVisitor } from '@1994/lambda/database';
import type { Machines } from '@1994/lambda/machines';
import { createRequire } from 'node:module';
import type { Rust } from '../../../checker/src/judge.ts';
import { cloud, type Database } from '../real/walk.ts';
import { savedCustomer } from '../../../checker/test/saved.ts';

const docker = (...args: string[]) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
/** How a container names this computer. */
const FROM_INSIDE = 'host.docker.internal';

/** AWS on this computer, with real machines: each one is a container of the real image, and everything else is the code of our Lambdas. */
export async function here(db: Database) {
  const c = cloud(db, createRequire(import.meta.url)('../../../../crates/web/pkg-node/web.js') as Rust);
  c.store.set(db.object, pack(savedCustomer().before));
  const made: string[] = [];
  /** What goes wrong next, by the path of the request. It is asked once for each request. */
  const faults: ((path: string) => 'lose the answer' | undefined)[] = [];

  /** Why a try ended, in the words that the machine told the database. */
  const ended: string[] = [];
  const server = createServer(async (req, res) => {
    const parts: Buffer[] = [];
    for await (const part of req) parts.push(part as Buffer);
    const body = Buffer.concat(parts);
    const path = req.url!;
    const fault = faults.map((f) => f(path)).find(Boolean);
    const say = (status: number, data: string | Uint8Array) => (fault ? req.socket.destroy() : res.writeHead(status).end(data));
    if (path.startsWith('/store/')) {
      const object = decodeURIComponent(path.slice(7));
      if (req.method === 'GET') return c.store.has(object) ? say(200, c.store.get(object)!) : say(404, '');
      if (req.headers['if-none-match'] !== '*') return say(403, '');
      if (c.store.has(object)) return say(412, '');
      c.store.set(object, new Uint8Array(body));
      return say(200, '');
    }
    if (path.startsWith('/data/')) {
      if (/give_up|report_failure/.test(path)) ended.push(`${path.split('/').at(-1)}: ${JSON.parse(body.toString()).reason}`);
      const r = await fetch(`${db.url}/${path.slice(6)}`, { method: 'POST', headers: { apikey: String(req.headers.apikey), 'content-type': 'application/json' }, body });
      const text = await r.text();
      if (!r.ok) ended.push(`${path.split('/').at(-1)}: ${r.status} ${text}`);
      return say(r.status, text);
    }
    const r = path.startsWith('/checker') ? await c.checker(JSON.parse(body.toString())) : await c.gate(path.replace(/^\/gate/, ''), JSON.parse(body.toString()));
    return say(r.status, JSON.stringify(r.body));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const at = `http://${FROM_INSIDE}:${(server.address() as AddressInfo).port}`;

  const machines: Machines = {
    async run(number, payload) {
      const name = `1994-${number}`;
      docker('run', '-d', '--name', name, '--platform', 'linux/amd64', '--cap-add', 'NET_ADMIN', '-p', '127.0.0.1::8080', '-p', '127.0.0.1::9000', '1994-machine');
      made.push(name);
      const port = (n: number) => docker('port', name, `${n}/tcp`).split(':').at(-1);
      const body = JSON.stringify({ runHookPayload: JSON.stringify(payload) });
      for (let n = 0; ; n++) {
        const ok = await fetch(`http://127.0.0.1:${port(9000)}/aws/lambda-microvms/runtime/v1/run`, { method: 'POST', body }).then((r) => r.ok, () => false);
        if (ok) break;
        if (n > 100) throw Error('the machine does not answer');
        await new Promise((r) => setTimeout(r, 100));
      }
      return { id: name, url: `127.0.0.1:${port(8080)}` };
    },
    alive: async (id) => docker('inspect', '-f', '{{.State.Running}}', id) === 'true',
    stop: async (id) => { docker('kill', id); },
    key: async () => 'a key of AWS',
    look: async ({ url }) => { await fetch(`http://${url}/look`, { method: 'POST' }); },
  };
  Object.assign(c.tools, {
    machines, house: { backend: `${at}/data`, publishableKey: db.publicKey, gate: `${at}/gate`, checker: `${at}/checker` },
    links: {
      read: async (o: string) => `${at}/store/${encodeURIComponent(o)}`,
      write: async (o: string) => ({ url: `${at}/store/${encodeURIComponent(o)}`, headers: { 'if-none-match': '*' } }),
    },
  });

  /** A visitor with a guest shop of their own. */
  async function guest() {
    const visitor = asVisitor(db.url, db.publicKey);
    const me = (await visitor('open_guest_shop', {})) as { shopId: string; guestCredential: string };
    const who = { shopId: me.shopId, guestCredential: me.guestCredential };
    const save = savedCustomer().held.request;
    if (save.kind !== 'add') throw Error('an add');
    const { group: _, ...values } = save.values;
    const read = (id: string) => visitor('read_job', { job_id: id, guest_credential: me.guestCredential }) as Promise<{ state: string; reason?: string; receipt?: Record<string, unknown> }>;
    return {
      ...who, read,
      async add(name: string) {
        const id = crypto.randomUUID();
        await visitor('add_job', { job: { ...save, id, shopId: me.shopId, values: { ...values, name } }, guest_credential: me.guestCredential });
        return id;
      },
      wake: (jobId: string) => c.gate('/wake', { ...who, jobId }),
      door: () => c.gate('/door', { contract: CONTRACT_VERSION, ...who }),
      find: (query: string) => visitor('find_records', { shop_id: me.shopId, form_id: save.formId, query, guest_credential: me.guestCredential }) as Promise<{ key: string; rev: number; copy: string }[]>,
      async ends(id: string, seconds = 120) {
        for (const until = Date.now() + seconds * 1000; ; await new Promise((r) => setTimeout(r, 250))) {
          const job = await read(id);
          if (!['waiting', 'typing', 'checking'].includes(job.state)) {
            if (job.state !== 'saved') console.warn([...ended, ...made.map((m) => execFileSync('sh', ['-c', `docker logs ${m} 2>&1 | tail -20`], { encoding: 'utf8' }))].join('\n'));
            return job;
          }
          if (Date.now() > until) throw Error(`still ${job.state}\n${made.map((m) => docker('logs', m)).join('\n')}`);
        }
      },
    };
  }
  return {
    c, guest, made, faults, ended, docker,
    stop() {
      for (const name of made) docker('rm', '-f', name);
      server.closeAllConnections();
      server.close();
    },
  };
}
