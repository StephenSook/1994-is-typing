// The truth of the random test: small shops that take entries as the database does and type them as the machine does.
import type { CloudJob, JobAnswer, JobInSnapshot, JobState, ReceiptView, RecordRow, Vals } from '@1994/contract';
import { createHash } from 'node:crypto';
import { customer } from '../../src/app/programs/sccv';
import type { Chance } from './chance';

export const LATER = '2099-01-01T00:00:00Z';
const COPY = 'a'.repeat(64);
/** Nobody sends a change over other words than the ones that the record holds. */
const hashOf = ({ key, values }: Pick<Row, 'key' | 'values'>) => createHash('sha256').update(JSON.stringify([key, Object.entries(values).sort()])).digest('hex');
const FILE = 'CVBCLIEN.DBF';
/** The boxes that a person can fill. */
const REST = customer.fields.filter((f) => f.key !== customer.rowKey.box && f.fixed === undefined);

interface Row { key: string; values: Vals; version: number; rev: number }
interface Job {
  id: string; kind: 'add' | 'edit' | 'undo'; state: JobState; stateVersion: number;
  send: Vals; row?: { key: string; version: number; hash: string };
  /** The entry that this one takes back, or that it puts over another one. */
  of?: string;
  /** Another person made it. */
  others?: boolean;
  receipt?: ReceiptView; receiptTooLarge?: true; reason?: string;
  /** Since which moment the book holds exactly these words, and until when. */
  good: [moment: number, yes: boolean][];
}
/** What a shop says to a page. `moment` = when it said so, for the checks only. */
export interface Word { moment: number; about: 'all' | string[]; event: Record<string, unknown> }
export const no = (code: string) => Object.assign(Error(code), { status: 400, code });

/** The two that a form sends. */
export type Typed = Extract<CloudJob, { kind: 'add' | 'edit' }>;

export class Shop {
  moment = 1;
  headRev = 1;
  over = false;
  /** It belongs to other people, and this browser was invited. */
  others = false;
  readonly jobs = new Map<string, Job>();
  readonly rows = new Map<string, Row>();
  readonly old: Word[] = [];
  /** Whose record it was, for each number and version. */
  readonly names = new Map<string, string>();
  /** What a browser needs to be in this shop. */
  get ticket() { return { shopId: this.id, guestCredential: this.id, endsAt: LATER }; }
  /** The machine lists only the last ones. Some lists are so short that an entry falls out at once. */
  private readonly listed: number;
  private keys = 900;
  private readonly previews = new Map<string, { of: string; head: number }>();
  private readonly wished = new Set<string>();
  constructor(readonly id: string, private readonly by: Chance, private readonly tell: (shop: Shop, word: Word) => void) { this.listed = by.of([1, 2, 5]); }

  private seen({ id, kind, state, stateVersion, receipt, receiptTooLarge, reason }: Job): JobInSnapshot {
    const line = [...this.jobs.values()].filter((j) => j.state === 'waiting');
    return { id, kind, state, stateVersion, ...(state === 'waiting' && { queuePosition: line.findIndex((j) => j.id === id) }), ...(receipt && { receipt }), ...(receiptTooLarge && { receiptTooLarge }), ...(reason && { reason }) };
  }
  /** What a call gives back names the shop too. */
  private said(job: Job): JobAnswer { return { shopId: this.id, rightsVersion: 1, ...this.seen(job) }; }
  private open() { if (this.over) throw no('SHOP_ENDED'); }
  private set(job: Job, state: JobState, more: Partial<Job> = {}) {
    Object.assign(job, { receipt: undefined, receiptTooLarge: undefined, reason: undefined }, more, { state, stateVersion: job.stateVersion + 1 });
    this.moment++;
    this.tell(this, { moment: this.moment, about: job.kind === 'undo' && state === 'saved' ? [job.id, job.of!] : [job.id], event: { t: 'job', headRev: this.headRev, ...this.seen(job) } });
  }
  private put(id: string, kind: Job['kind'], more: Pick<Job, 'send' | 'row' | 'of'>): JobAnswer {
    const job: Job = { id, kind, state: 'waiting', stateVersion: 1, good: [], ...more };
    this.jobs.set(id, job);
    this.moment++;
    this.tell(this, { moment: this.moment, about: [id], event: { t: 'job', headRev: this.headRev, ...this.seen(job) } });
    return this.said(job);
  }

  // What the database can be asked. The same number again gives the job as it is now.
  add(job: Typed): JobAnswer {
    this.open();
    const here = this.jobs.get(job.id);
    if (here) {
      if (JSON.stringify(here.send) !== JSON.stringify(job.values)) throw no('OTHER_BODY');
      return this.said(here);
    }
    if (job.shopId !== this.id) throw no('OTHER_SHOP');
    return this.put(job.id, job.kind, { send: job.values, ...(job.kind === 'edit' && { row: { key: job.editsRow.key, version: job.editsRow.rowVersion, hash: job.editsRow.seenHash } }) });
  }
  read(id: string): JobAnswer | null {
    this.open();
    const job = this.jobs.get(id);
    return job ? this.said(job) : null;
  }
  find(query: string): RecordRow[] {
    this.open();
    return [...this.rows.values()].filter((r) => r.key === query || !/^\d+$/.test(query)).slice(-3)
      .map(({ key, values, version, rev }) => ({ rev, formId: 'customer', key, rowVersion: version, hash: hashOf({ key, values }), copy: COPY, values: { ...values } }));
  }
  preview(of: string, head: number) {
    this.open();
    const job = this.jobs.get(of);
    const row = [...this.rows.values()].find((r) => r.rev === job?.receipt?.rev);
    const refuse = (details: string) => Object.assign(Error(details), { status: 409, code: 'PT409', details });
    if (job?.kind !== 'add') throw refuse('only_an_add');
    if (job.state !== 'saved') throw refuse('not_saved');
    if (!row) throw refuse('changed_later');
    if (head !== this.headRev) throw refuse('book_moved');
    // A machine has to make it, so the first answer is always: not yet.
    if (!this.wished.has(`${of} ${head}`)) { this.wished.add(`${of} ${head}`); return null; }
    const previewId = this.by.uuid();
    this.previews.set(previewId, { of, head });
    return { previewId, targetJobId: of, expectedHead: head, gone: [{ file: FILE, rowNumber: 23, key: row.key, before: { code: row.key, ...row.values }, after: null, beforeBytes: null, afterBytes: null }], laterJobs: 0, endsAt: LATER };
  }
  undo(id: string, previewId: string): JobAnswer {
    this.open();
    const here = this.jobs.get(id);
    if (here) return this.said(here);
    const preview = this.previews.get(previewId);
    if (!preview) throw no('NO_PREVIEW');
    // As the database does it: the yes was to another version of the book.
    if (preview.head !== this.headRev) { this.put(id, 'undo', { send: {}, of: preview.of }); this.set(this.jobs.get(id)!, 'conflict'); return this.said(this.jobs.get(id)!); }
    return this.put(id, 'undo', { send: {}, of: preview.of });
  }

  /** What the machine tells a page that asks for everything. */
  picture(): Word {
    const word: Word = { moment: this.moment, about: 'all', event: { t: 'snapshot', headRev: this.headRev, eventNo: this.moment, rightsVersion: 1, power: 'on', paused: false, jobs: [...this.jobs.values()].slice(-this.listed).map((j) => this.seen(j)) } };
    this.old.push(word);
    return word;
  }

  /** The machine does one thing: it begins with an entry, looks into the file, or says what became of it. */
  work(faults: boolean) {
    const all = [...this.jobs.values()];
    const job = all.find((j) => j.state === 'typing' || j.state === 'checking') ?? all.find((j) => j.state === 'waiting');
    if (!job) return;
    if (job.state === 'waiting') return this.set(job, 'typing');
    if (job.state === 'typing') return this.set(job, 'checking');
    if (job.kind === 'undo') return this.takeBack(job);
    const row = job.row && this.rows.get(job.row.key);
    if (job.row && (row?.version !== job.row.version || hashOf(row) !== job.row.hash)) return this.set(job, 'conflict');
    const end = faults ? this.by.pick({ good: 60, wrong: 14, refused: 8, unsure: 10, set_aside: 8 }) : 'good';
    if (end === 'refused') return this.set(job, 'refused', { reason: 'NAO' });
    // Nobody could tell. The row can be there all the same.
    if (end === 'unsure' || end === 'set_aside') { if (this.by.luck(50)) this.type(job, job.send); return this.set(job, end, { reason: 'strange_screen' }); }
    this.save(job, end === 'good');
  }
  private type(job: Job, words: Vals): Row {
    const key = job.row?.key ?? String(++this.keys);
    const before = this.rows.get(key);
    const row = { key, values: { ...before?.values, ...words }, version: (before?.version ?? 0) + 1, rev: ++this.headRev };
    this.rows.set(key, row);
    this.names.set(`${key} ${row.version}`, row.values.name ?? '');
    return row;
  }
  private save(job: Job, good: boolean) {
    // A sign or a letter that is not the person's, a box that the check does not speak about, one that the form hides from nobody, one without its
    // evidence, one that is there twice, one that the person left empty, or a receipt that does not fit into a message.
    const how = good ? 'good' : this.by.pick({ sign: 4, letter: 3, silent: 3, number: 1, hidden: 3, unseen: 2, double: 2, large: 2, extra: job.kind === 'add' ? 2 : 0 });
    // The signs of a box with a pattern belong to the pattern, so only a box without one shows a lost sign.
    const [name, value] = this.by.of(Object.entries(job.send).filter(([key, v]) => v && (how !== 'sign' || key === 'name' || key === 'address')));
    const words = { ...job.send };
    if (how === 'sign') words[name] = /[^A-Z0-9 ]/.test(value) ? value.replace(/[^A-Z0-9 ]/, '') : `${value}.`;
    if (how === 'letter') words[name] = `${value}X`;
    const row = this.type(job, words);
    const said = Object.entries(words).filter(([key]) => (how !== 'silent' && how !== 'hidden') || key !== name);
    const fields: ReceiptView['fields'] = said.map(([key, text]) => ({ key, asked: text, shown: text, found: text, ...(key === name && how === 'unseen' && { shown: undefined }) }));
    if (how === 'extra') fields.splice(fields.findIndex((f) => f.key === 'city') >>> 0, 1, { key: 'city', found: 'RECIFE' });
    if (how === 'double') fields.push({ key: name, asked: `${value}X`, shown: `${value}X`, found: `${value}X` });
    // The receipt of a new record tells of every box of the form, also of one that the request did not have.
    if (job.kind === 'add') for (const { key } of REST) if (!Object.hasOwn(words, key)) fields.push({ key, asked: '', shown: '', found: '' });
    // The program picked the number of a new customer, and the group comes from the form.
    if (job.kind === 'add') fields.unshift({ key: 'code', shown: row.key, found: row.key }, { key: 'group', asked: 'N', shown: 'N', found: 'N' });
    const receipt: ReceiptView = {
      jobId: how === 'number' ? this.by.uuid() : job.id, place: 'cloud', kind: job.kind, rev: row.rev, device: 'phone', file: FILE, changedRowKey: row.key, ms: 5, hidden: how === 'hidden' ? [name] : [],
      rowsBefore: this.rows.size - (job.kind === 'add' ? 1 : 0), rowsAfter: this.rows.size,
      fields,
    };
    job.good.push([this.moment + 1, how === 'good']);
    this.set(job, 'saved', how === 'large' ? { receiptTooLarge: true } : { receipt });
  }
  private takeBack(job: Job) {
    const target = this.jobs.get(job.of!)!;
    const row = [...this.rows.values()].find((r) => r.rev === target.receipt?.rev);
    if (!row || target.state !== 'saved') return this.set(job, 'conflict');
    this.rows.delete(row.key);
    const rev = ++this.headRev;
    target.good.push([this.moment + 1, false]);
    job.good.push([this.moment + 1, true]);
    // The machine names the undo and not each entry that it changed. That is why a page has to ask for a new picture.
    Object.assign(target, { state: 'undone', stateVersion: target.stateVersion + 1 });
    this.moment++;
    this.set(job, 'saved', { receipt: { jobId: job.id, place: 'cloud', kind: 'undo', rev, device: 'phone', file: FILE, targetJobId: target.id, goneRowKey: row.key, rowsBefore: this.rows.size + 1, rowsAfter: this.rows.size, laterJobsSame: true, ms: 5, hidden: [], fields: [] } });
  }
  /** Somebody else takes an entry back, from another phone. */
  takenBack(id: string, named = false) {
    if (this.over || [...this.jobs.values()].some((j) => j.kind === 'undo' && j.of === id && j.state !== 'conflict')) return;
    const job: Job = { id: this.by.uuid(), kind: 'undo', state: 'checking', stateVersion: 3, send: {}, of: id, others: true, good: [] };
    this.jobs.set(job.id, job);
    this.takeBack(job);
    // It can name the entry itself too, after the undo.
    const target = this.jobs.get(id)!;
    if (named && target.state === 'undone') this.tell(this, { moment: this.moment, about: [id], event: { t: 'job', headRev: this.headRev, ...this.seen(target) } });
  }
  /** Somebody else changes a record here. */
  elsewhere() {
    const rows = [...this.rows.values()];
    if (!rows.length) return;
    const row = this.by.of(rows);
    const job: Job = { id: this.by.uuid(), kind: 'edit', state: 'checking', stateVersion: 3, send: { address: `RUA ${this.moment}` }, row: { key: row.key, version: row.version, hash: hashOf(row) }, good: [] };
    this.jobs.set(job.id, job);
    this.save(job, true);
  }

  /** Somebody deletes a record and makes another one, which gets the same number. */
  remade(key: string) {
    const row = this.rows.get(key);
    if (!row) return;
    const id = this.by.uuid();
    const values = { name: `BOB ${this.moment}`, address: 'RUA OUTRA', postcode: '13010-000', state: 'SP' };
    this.rows.set(key, { key, values, version: row.version + 1, rev: ++this.headRev });
    this.names.set(`${key} ${row.version + 1}`, values.name);
    this.jobs.set(id, { id, kind: 'add', state: 'checking', stateVersion: 3, send: {}, others: true, good: [] });
    this.set(this.jobs.get(id)!, 'saved', { receipt: { jobId: id, place: 'cloud', kind: 'add', rev: this.headRev, device: 'phone', ms: 5, hidden: [], rowsBefore: this.rows.size - 1, rowsAfter: this.rows.size, changedRowKey: key, file: FILE, fields: [{ key: 'code', shown: key, found: key }] } });
  }

  /** Did the book ever hold them, and did a check say so? */
  held(id: string) { return !!this.jobs.get(id)?.good.some(([, yes]) => yes); }
  /** Did the book hold exactly these words, and did a check say so, at that moment? */
  holds(id: string, moment: number) {
    return this.jobs.get(id)?.good.findLast(([from]) => from <= moment)?.[1] ?? false;
  }
}
