// One pretend shop for one test: its line, its records, its machine and its old screen. It speaks the contract and nothing else.
import { createHash, randomUUID } from 'node:crypto';
import { CloudJob, ClientMessage, LiveEvent, type DoorAnswer, type JobAnswer, type JobInSnapshot, type Key, type ReceiptView, type RecordRow } from '@1994/contract';
import { customer, hex, inBox, say, screen, TABLE, write, type Picture } from './program.ts';

const HOUR = 3600000;
const SHA = 'a'.repeat(64);
/** Another text is another hash, as in the real book. */
const hashOf = (values: RecordRow['values']) => createHash('sha256').update(JSON.stringify(values)).digest('hex');
/** What the real shop answers to a wish that came too late. */
const late = (word: string) => Object.assign(Error('the book went on'), { status: 409, code: 'PT409', details: word });
const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');
const { fields } = customer;

/** What a test can choose. */
export interface Rules {
  door: 'aws' | 'full' | 'off' | 'old_app' | 'lost' | 'ended';
  /** The socket is asked for, and nobody answers. */
  silent: boolean;
  /** Milliseconds from the first ask to the first picture. */
  start: number;
  /** Milliseconds for each letter. */
  letter: number;
  /** Every entry stands still after its first box, until the power goes or this is off again. So no clock decides what a test sees of it. */
  stand: boolean;
  /** What the check says about the next entries. */
  end: 'saved' | 'refused' | 'conflict' | 'unsure' | 'set_aside';
  /** Stops before the check, until the test lets it go on. */
  hold: boolean;
  /** The power stays off until the test lets it come back. */
  dark: boolean;
  /** May the page read when an answer was written? Not every server allows that. */
  date: boolean;
  /** The database does not answer. */
  database: 'on' | 'off';
  /** What becomes of the preview of an undo, after the first null. */
  preview: 'made' | 'never' | 'cannot';
}
const RULES: Rules = { door: 'aws', silent: false, start: 300, letter: 12, stand: false, end: 'saved', hold: false, dark: false, date: true, database: 'on', preview: 'made' };
type Body = LiveEvent extends infer E ? (E extends unknown ? Omit<E, 'shopId' | 'fence' | 'seq'> : never) : never;
export interface Page { send: (event: LiveEvent) => void; close: () => void; seq: number }

const wait = (ms: number) => new Promise<void>((go) => { setTimeout(go, ms); });

export class World {
  rules = { ...RULES };
  shopId = randomUUID();
  credential = randomUUID() + randomUUID();
  /** Each works once. */
  private invitations = new Set<string>();
  endsAt = new Date(Date.now() + HOUR).toISOString();
  opened = 0;
  /** Everything the page asked for, so a test can count it. */
  readonly asked: string[] = [];
  readonly pressed: Key[] = [];
  private jobs = new Map<string, JobInSnapshot>();
  private bodies = new Map<string, CloudJob>();
  private pages = new Set<Page>();
  private records: RecordRow[] = [];
  private rows = 22;
  private rev = 1;
  private head = 1;
  private fence = 1;
  private frame = 1;
  private picture: Picture = screen('main-menu');
  private power: 'on' | 'stopped' | 'starting' = 'on';
  private paused = false;
  private person: { jobId: string; lease: number; until: string } | undefined;
  private started = 0;
  private running = false;
  private cuts = new Map<string, 'asked' | 'stopped' | 'starting' | 'ready' | 'failed'>();
  private previews = new Map<string, { target: string; head: number }>();
  /** The customers at each version of the book, so a copy can really be put back. */
  private books = new Map<number, { records: RecordRow[]; rows: number }>();
  private wished = new Set<string>();
  /** The bell rang since the last wish for a preview. */
  rung = false;

  // ---------- the database ----------

  invite() { const token = randomUUID(); this.invitations.add(token); return token; }
  /** From here on this world plays the shop that the visitor was invited to. Wrong and used look the same from outside. */
  private useInvitation(token: string) {
    if (!this.invitations.delete(token)) throw Object.assign(Error('this invitation does not work'), { status: 404 });
    this.shopId = randomUUID();
    this.credential = randomUUID() + randomUUID();
    this.jobs.clear();
    this.records = [];
    return { shopId: this.shopId, guestCredential: this.credential, endsAt: this.endsAt };
  }
  open() { this.opened++; return { shopId: this.shopId, guestCredential: this.credential, endsAt: this.endsAt }; }

  call(name: string, args: Record<string, unknown>): unknown {
    this.asked.push(name);
    if (name === 'open_guest_shop') return this.open();
    if (name === 'join_guest_shop') return this.useInvitation(String(args.invitation));
    if (args.guest_credential !== this.credential || args.shop_id !== this.shopId) throw Error('not your shop');
    switch (name) {
      case 'add_job': return this.add(CloudJob.parse(args.job));
      case 'read_job': { const job = this.jobs.get(String(args.job_id)); return job ? this.answer(job) : null; }
      case 'find_records': return this.records.filter((r) => [r.key, ...Object.values(r.values)].some((v) => v.toUpperCase().includes(String(args.query).toUpperCase())));
      case 'take_keyboard': return this.queue(String(args.request_id), 'desk');
      case 'preview_undo': return this.preview(String(args.target_job_id), Number(args.expected_head));
      case 'request_undo': {
        const old = this.jobs.get(String(args.request_id));
        if (old) return this.answer(old);
        const wish = this.previews.get(String(args.preview_id));
        if (!wish) throw late('no_preview');
        if (wish.head !== this.head) throw late('book_moved');
        return this.queue(String(args.request_id), 'undo', wish.target);
      }
      case 'restore_copy': {
        const old = this.jobs.get(String(args.request_id));
        if (old) return this.answer(old);
        // The person said yes to one version of the book, and not to what came after it.
        if (Number(args.expected_head) !== this.head) throw late('book_moved');
        return this.queue(String(args.request_id), 'restore', String(args.rev));
      }
      default: throw Error('no such call');
    }
  }

  /** Every job that the shop gives back names its shop. */
  private answer = (job: JobInSnapshot): JobAnswer => ({ shopId: this.shopId, rightsVersion: 1, ...job });

  private add(body: CloudJob): JobAnswer {
    const old = this.jobs.get(body.id);
    if (old) return this.answer(old);
    this.bodies.set(body.id, body);
    return this.queue(body.id, body.kind);
  }

  private targets = new Map<string, string>();
  private queue(id: string, kind: JobInSnapshot['kind'], target?: string): JobAnswer {
    if (target) this.targets.set(id, target);
    const ahead = [...this.jobs.values()].filter((j) => ['waiting', 'typing', 'checking'].includes(j.state)).length;
    const job: JobInSnapshot = { id, kind, state: 'waiting', stateVersion: 1, queuePosition: ahead };
    this.jobs.set(id, job);
    // The machine hears of a new entry a moment after the database has it.
    setTimeout(() => { this.tellJob(job); void this.work(); }, 30);
    return this.answer(job);
  }

  /** The first answer is null, as in the real shop: the bell has to ring, and then a machine makes the preview. */
  private preview(target: string, expectedHead: number) {
    const job = this.jobs.get(target);
    const no = (word: string) => Object.assign(Error('this entry cannot be taken back'), { status: 409, code: 'PT409', details: word });
    if (job?.kind !== 'add') throw no('only_an_add');
    if (job.state !== 'saved') throw no('not_saved');
    if (expectedHead !== this.head) throw no('book_moved');
    const wish = `${target} ${expectedHead}`;
    if (!this.wished.has(wish)) { this.wished.add(wish); this.rung = false; return null; }
    if (!this.rung || this.rules.preview === 'never') return null;
    if (this.rules.preview === 'cannot') throw no('cannot_rebuild');
    const { receipt } = job;
    const previewId = randomUUID();
    this.previews.set(previewId, { target, head: expectedHead });
    // The record that goes out again: it is there before the undo, and not after it.
    const before = Object.fromEntries((receipt?.fields ?? []).map((f) => [f.key, f.found ?? '']));
    return { previewId, targetJobId: target, expectedHead, gone: [{ file: 'CVBCLIEN.DBF', rowNumber: this.rows, key: receipt?.changedRowKey ?? '', before, after: null, beforeBytes: null, afterBytes: null }], laterJobs: this.head - (receipt?.rev ?? this.head), endsAt: this.endsAt };
  }

  // ---------- the gate ----------

  async door(url: string): Promise<{ status: number; answer: DoorAnswer | { error: string } }> {
    this.asked.push('door');
    this.started ||= Date.now();
    const { door, start } = this.rules;
    if (door === 'lost') return { status: 500, answer: { error: 'broken' } };
    if (door === 'ended') return { status: 404, answer: { error: 'no shop' } };
    if (door === 'full' || door === 'off') return { status: 503, answer: { source: 'practice', reason: door } };
    if (door === 'old_app') return { status: 426, answer: { source: 'old_app' } };
    const left = this.started + start - Date.now();
    if (left > 1000) return { status: 202, answer: { source: 'starting', waitingFor: 'machine', retryAfterSeconds: 1 } };
    if (left > 0) await wait(left);
    return { status: 200, answer: { source: 'aws', url, token: 'only-for-this-test', port: 8080, sees: 'everything', endsAt: this.endsAt } };
  }

  cut(): string {
    this.asked.push('cut');
    const id = randomUUID();
    this.cuts.set(id, 'asked');
    void this.powerCut(id);
    return id;
  }
  cutState = (id: string) => this.cuts.get(id);

  private async powerCut(id: string) {
    await wait(250);
    this.power = 'stopped';
    this.tell({ t: 'power', state: 'stopped' });
    this.cuts.set(id, 'stopped');
    this.dropPages();
    await wait(900);
    while (this.rules.dark) await wait(40);
    this.cuts.set(id, 'starting');
    this.power = 'starting';
    this.fence++;
    await wait(900);
    this.power = 'on';
    this.running = false;
    this.picture = screen('main-menu');
    this.cuts.set(id, 'ready');
    this.tell({ t: 'power', state: 'on' });
    this.tellScreen();
    void this.work();
  }

  // ---------- the socket ----------

  join(page: Page) { this.pages.add(page); this.snapshot(page); }
  leave(page: Page) { this.pages.delete(page); }
  /** The database forgets the newest entry. The line says nothing of it. */
  lose() { this.jobs.delete([...this.jobs.keys()].at(-1)!); }
  dropPages() { for (const page of [...this.pages]) page.close(); }

  hear(page: Page, text: string) {
    const message = ClientMessage.parse(JSON.parse(text));
    if (message.t === 'here') return this.to(page, { t: 'here' });
    this.asked.push(message.t);
    if (message.t === 'need_snapshot') this.snapshot(page);
    if (message.t === 'need_full_screen') this.to(page, this.full());
    if (message.t === 'press' && message.lease === this.person?.lease) this.press(message.press);
    if (message.t === 'give_keyboard' && message.lease === this.person?.lease) this.giveBack();
  }

  private to(page: Page, body: Body) { page.send(LiveEvent.parse({ ...body, shopId: this.shopId, fence: this.fence, seq: ++page.seq })); }
  private tell(body: Body) { for (const page of this.pages) this.to(page, body); }
  private full = (): Body => ({ t: 'screen', full: true, frame: this.frame, rows: 25, cols: 80, cells: b64(this.picture.cells), colours: b64(this.picture.colours), cursor: this.picture.cursor, table: TABLE });

  private snapshot(page: Page) {
    this.to(page, { t: 'snapshot', headRev: this.head, eventNo: 1, rightsVersion: 1, power: this.power, paused: this.paused, jobs: [...this.jobs.values()] });
    this.to(page, this.full());
    this.to(page, this.holder());
  }
  private holder(): Body {
    return this.person ? { t: 'keyboard', holder: 'person', mine: true, ...this.person } : { t: 'keyboard', holder: 'driver', mine: false };
  }

  private show(next: Picture) {
    const before = this.picture;
    this.picture = next;
    this.frame++;
    const row = (p: Uint8Array, r: number) => p.subarray(r * 80, r * 80 + 80);
    const changed = Array.from({ length: 25 }, (_, r) => r).filter((r) => b64(row(before.cells, r)) !== b64(row(next.cells, r)) || b64(row(before.colours, r)) !== b64(row(next.colours, r)));
    this.tell({ t: 'screen', full: false, frame: this.frame, baseFrame: this.frame - 1, changed: changed.map((r) => ({ row: r, cells: b64(row(next.cells, r)), colours: b64(row(next.colours, r)) })), cursor: next.cursor });
  }
  private tellScreen() { this.frame++; this.tell(this.full()); }

  private tellJob(job: JobInSnapshot) {
    const { queuePosition, ...rest } = job;
    this.tell({ t: 'job', headRev: this.head, ...rest, ...(job.state === 'waiting' && { queuePosition }) } as Body);
  }
  private move(id: string, state: JobInSnapshot['state'], more: Partial<JobInSnapshot> = {}) {
    const { queuePosition: _, ...job } = this.jobs.get(id)!;
    const next = { ...job, ...more, state, stateVersion: job.stateVersion + 1 } as JobInSnapshot;
    this.jobs.set(id, next);
    this.tellJob(next);
  }

  // ---------- the machine ----------

  /** Types the waiting entries, one after another. */
  private async work() {
    if (this.running || this.power !== 'on' || this.person || this.paused) return;
    const next = [...this.jobs.values()].find((j) => j.state === 'waiting' || j.state === 'typing' || j.state === 'checking');
    if (!next) return;
    this.running = true;
    const { fence } = this;
    if (next.kind === 'desk') this.lend(next.id);
    else if (next.kind === 'undo' || next.kind === 'restore') this.goBack(next);
    else await this.type(next.id);
    if (this.fence !== fence) return;
    this.running = false;
    [...this.jobs.values()].filter((j) => j.state === 'waiting').forEach((j, i) => { const moved = { ...j, queuePosition: i, stateVersion: j.stateVersion + 1 }; this.jobs.set(j.id, moved); this.tellJob(moved); });
    void this.work();
  }

  private async type(id: string) {
    const { fence } = this;
    const gone = () => this.fence !== fence || this.power !== 'on';
    const body = this.bodies.get(id)!;
    const values = 'values' in body ? body.values : {};
    this.move(id, 'typing');
    this.show(screen('form-open'));
    // The number of a new customer is the next free one. The machine that types finds it.
    if (body.kind === 'add') this.show(write(this.picture, fields[0]!, String(901 + this.rows).padStart(5)));
    if (body.kind === 'edit') for (const f of fields) { const old = f.key === 'code' ? body.editsRow.key.padStart(5) : this.records.find((r) => r.key === body.editsRow.key)?.values[f.key]; if (old) this.show(write(this.picture, f, inBox(f, old))); }
    for (const field of fields) {
      const sent = values[field.key];
      if (!sent) continue;
      const text = inBox(field, sent);
      this.show({ ...this.picture, cursor: [field.box.at[0], field.box.at[1]] });
      this.tell({ t: 'box', jobId: id, key: field.key, phase: 'started' });
      for (let n = 1; n <= text.length; n++) {
        await wait(this.rules.letter);
        if (gone()) return;
        this.show(write(this.picture, field, text, n));
      }
      await wait(this.rules.letter * 4);
      if (gone()) return;
      this.tell({ t: 'box', jobId: id, key: field.key, phase: 'matched' });
      while (this.rules.stand && !gone()) await wait(40);
      if (gone()) return;
    }
    const seen = body.kind === 'edit' ? this.records.find((r) => r.key === body.editsRow.key) : undefined;
    const end = body.kind === 'edit' && (seen?.rowVersion !== body.editsRow.rowVersion || seen.hash !== body.editsRow.seenHash) ? 'conflict' : this.rules.end;
    if (end === 'conflict' || end === 'refused') {
      this.show(say(this.picture, 'CODIGO JA CADASTRADO'));
      return this.move(id, end, { reason: end === 'refused' ? 'CODIGO JA CADASTRADO' : 'row_changed' });
    }
    this.show(say(this.picture, 'Os dados estao corretos  (S/N)?'));
    this.move(id, 'checking');
    await wait(this.rules.letter * 12);
    while (this.rules.hold && !gone()) await wait(40);
    if (gone()) return;
    if (end !== 'saved') return this.move(id, end, { reason: end === 'unsure' ? 'strange_screen' : 'failed_twice' });
    this.save(id, body, values);
    this.show(screen('main-menu'));
  }

  private save(id: string, body: CloudJob, values: Record<string, string>) {
    const add = body.kind === 'add';
    const before = this.rows;
    if (add) this.rows++;
    this.head = ++this.rev;
    const key = add ? String(900 + this.rows) : body.kind === 'edit' ? body.editsRow.key : '';
    const old = this.records.find((r) => r.key === key);
    const all = { ...old?.values, ...values };
    const row: RecordRow = { rev: this.rev, formId: customer.id, key, rowVersion: (old?.rowVersion ?? 0) + 1, hash: hashOf(all), values: all, copy: SHA };
    this.records = [...this.records.filter((r) => r.key !== key), row];
    this.keepBook();
    this.tell({ t: 'bytes', file: 'CVBCLIEN.DBF', at: 1154 + this.rows * 200, hex: hex(values.name ?? Object.values(values)[0] ?? ' ') });
    const { rev: _r, copy: _c, ...seen } = row;
    this.tell({ t: 'record', op: 'upsert', rev: this.rev, ...seen });
    // The check speaks about every box that was sent, also one that was emptied.
    const shown = fields.filter((f) => f.key in values || (add && f.fixed !== undefined));
    const word = (f: (typeof fields)[number]) => values[f.key] ?? f.fixed!;
    const receipt: ReceiptView = {
      jobId: id, place: 'cloud', kind: body.kind, rev: this.rev, device: 'Phone', file: 'CVBCLIEN.DBF', changedRowKey: key, rowsBefore: before, rowsAfter: this.rows, ms: 4100, hidden: [],
      // The program picked the number of a new customer, and nobody asked for it.
      fields: [...(add ? [{ key: customer.rowKey.box!, shown: key, found: key }] : []), ...shown.map((f) => ({ key: f.key, asked: word(f), shown: inBox(f, word(f)), found: word(f) }))],
    };
    this.move(id, 'saved', { receipt });
  }

  private keepBook() { this.books.set(this.rev, { records: this.records, rows: this.rows }); }
  private goBack(job: JobInSnapshot) {
    const target = this.targets.get(job.id)!;
    this.move(job.id, 'typing');
    const before = this.rows;
    const gone = job.kind === 'undo' ? { targetJobId: target, goneRowKey: this.jobs.get(target)?.receipt?.changedRowKey, laterJobsSame: true as const } : { sameAsRev: Number(target) };
    if (job.kind === 'undo') {
      this.rows--;
      this.records = this.records.filter((r) => r.key !== gone.goneRowKey);
      this.move(target, 'undone');
    } else this.restoreTo(Number(target));
    this.head = ++this.rev;
    this.keepBook();
    this.move(job.id, 'saved', { receipt: { jobId: job.id, place: 'cloud', kind: job.kind, rev: this.rev, device: 'Phone', file: 'CVBCLIEN.DBF', rowsBefore: before, rowsAfter: this.rows, ...gone, ms: 900, hidden: [], fields: [] } });
  }
  private restoreTo(rev: number) {
    const last = [...this.books.keys()].filter((at) => at <= rev).at(-1);
    ({ records: this.records, rows: this.rows } = last === undefined ? { records: [], rows: 22 } : this.books.get(last)!);
    for (const j of this.jobs.values()) if (j.state === 'saved' && j.receipt && j.receipt.rev > rev) this.move(j.id, 'undone');
  }

  // ---------- the keyboard ----------

  private lend(jobId: string) {
    this.move(jobId, 'typing');
    this.person = { jobId, lease: 7, until: new Date(Date.now() + 60000).toISOString() };
    this.tell(this.holder());
  }
  private giveBack() {
    const { jobId } = this.person!;
    this.person = undefined;
    this.move(jobId, 'checking');
    this.tell(this.holder());
    this.head = ++this.rev;
    this.move(jobId, 'saved', { receipt: { jobId, place: 'cloud', kind: 'desk', rev: this.rev, device: 'Phone', ms: 900, hidden: [], fields: [] } });
    void this.work();
  }
  private press(key: Key) {
    this.pressed.push(key);
    const words = this.pressed.map((k) => ('text' in k ? k.text : `<${k.key}>`)).join('').slice(-40);
    this.show(say(this.picture, words));
  }

  // ---------- what a test can do to it ----------

  /** An old message that was on its way for a long time: this entry was saved, says a machine that is gone. */
  late() {
    const old = [...this.jobs.values()].find((j) => j.state === 'undone' && j.receipt);
    if (!old) throw Error('nothing was undone');
    for (const page of this.pages) {
      const body = { shopId: this.shopId, t: 'job' as const, headRev: old.receipt!.rev, id: old.id, kind: old.kind, state: 'saved' as const, stateVersion: old.stateVersion + 5, receipt: old.receipt! };
      page.send(LiveEvent.parse({ ...body, fence: this.fence - 1, seq: page.seq + 1 }));
    }
  }
  /** Another phone changes a record of the shop. The news of it is lost on the way, so no page hears of it. Only the next picture, or a question to the shop, holds it. */
  changeRecord(key: string) {
    const address = '99 RUA OUTRA';
    const id = randomUUID();
    const rev = this.head = ++this.rev;
    this.records = this.records.map((r) => (r.key === key ? { ...r, rev, rowVersion: r.rowVersion + 1, hash: hashOf({ ...r.values, address }), values: { ...r.values, address } } : r));
    const receipt: ReceiptView = { jobId: id, place: 'cloud', kind: 'edit', rev, changedRowKey: key, device: 'Phone', file: 'CVBCLIEN.DBF', rowsBefore: this.rows, rowsAfter: this.rows, ms: 4100, hidden: [], fields: [{ key: 'address', asked: address, shown: address, found: address }] };
    this.jobs.set(id, { id, kind: 'edit', state: 'saved', stateVersion: 4, receipt });
    this.keepBook();
  }
  recordList = () => this.records.map(({ key, rowVersion, values }) => ({ key, rowVersion, values }));
  /** The shop goes back to an older copy while a phone was away. */
  restoreAway(rev: number) { this.restoreTo(rev); this.head = ++this.rev; this.fence++; }
  pause(on: boolean) { this.paused = on; this.tell({ t: 'line', paused: on }); if (!on) void this.work(); }
  jobList = () => [...this.jobs.values()].map(({ id, kind, state }) => ({ id, kind, state, values: (this.bodies.get(id) as { values?: Record<string, string> } | undefined)?.values }));
}
