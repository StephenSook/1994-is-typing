// The second small model: one client with its clocks, one or two entries, and a shop that says 403 or 503, falls silent, or answers slowly.
// It stands beside orders.ts, which has more entries and every order of the line, and no clock. As there, the world knows the truth and the client does not.

import CLOCK from '../clocks.json' with { type: 'json' };

/** What the client does. Each name is one sentence of the contract that can be taken back. */
export type Rules = {
  /** After a 403 only an answer to a later question, or the first picture of a line that was opened later, confirms the right. Or every answer and every message does. */
  refused: 'later' | 'anything' | 'an answer only';
  /** A list of records that was asked for under other rights, or before a 403, is thrown away. */
  lists: boolean;
  /** An entry needs a question for as long as nobody answered. Or only at the moment when something happened. */
  need: 'state' | 'moment';
  /** Without a line the client also asks about what is waiting, typing or checking. */
  open: boolean;
  /** add_job has the time limit of read_job. */
  addLimit: boolean;
  /** The right is asked about with an entry that the shop has and that need not wait. Or always with the first one, or also with one that the shop does not have. */
  right: 'who can' | 'the first' | 'also what the shop does not have';
  /** The answer that the shop has no such entry confirms the right. */
  nulls: boolean;
  /** Values go when nobody confirmed the right in time. */
  hides: boolean;
  /** A line on which nothing comes is given up. */
  silence: boolean;
  /** So many seconds after the last confirmation the client asks for a new one. */
  ask: number;
};
type Job = 'J' | 'K' | 'U' | 'R';
export type Script = readonly Partial<Record<Job, string>>[];
/** How often each thing may happen. ticks: how often the time may go on by one step. */
type Budget = { ticks: number; breaks: number; silent: number; lost: number; rights: number; refused: number; busy: number; away: number; restarts: number; lists: number; looks: number; quiet: number };
/** start: the moment that the client knows at the beginning. adds: J is not in the shop yet, and add_job goes out. noLine: after the first line no other one opens. out: a picture may leave out what is settled. */
export type Size = Budget & { script: Script; start: number; entries: number; adds: boolean; noLine: boolean; out: boolean; step: number; /** The first entry is not in the shop and never comes. The client does not know that yet. */ missing: boolean };
export type Broken = 'a' | 'b' | 'c' | 'w';

type Word = { k: 'job' | 'picture' | 'beat'; job: Job; t: number; r: number; out: boolean };
/** t: the moment of the answer, -1 before it. born: how many refusals the client had heard when it went out. */
type Call = { job: number; t: number; r: number; age: number; late: boolean; no: boolean; born: number; add: boolean };
type Entry = { v: number; word: '' | 'plain' | 'timed'; shown: number; must: boolean; wait: number; fails: number; since: number; seen: boolean };
type Client = {
  r: number; line: 'none' | 'wait' | 'on'; lineBorn: number; waits: number; needs: boolean; gap: boolean; quiet: number; said: number;
  /** The age of the newest confirmation of the right, and if a refusal stands against it. */
  right: number; dark: boolean; refusals: number; heard: Record<Job, number>; list: number; listBorn: number; e: Entry[];
};
type World = {
  t: number; r: number; no: boolean; up: boolean; mute: boolean; line: Word[]; calls: Call[]; find: { t: number; r: number; asked: number; born: number } | undefined; c: Client; left: Budget; hole: number; past: number;
  /** What the client was told: versions, rights. sure: the newest confirmation in the truth is younger than the last refusal. */
  told: number[]; toldR: number; sure: boolean;
  /** Since the right was lost, and since the last word of the line. */
  since: number; last: number; asked: number;
};
const FINAL = ['saved', 'undone'];
const OPEN = ['waiting', 'typing', 'checking'];
const ENTRIES: readonly Job[] = ['J', 'K'];
const LONG = 10_000;

export function model(size: Size, rules: Rules) {
  const { script, step } = size;
  const version = (job: Job, t: number) => script.slice(0, t).filter((tx) => job in tx).length;
  const state = (job: Job, v: number) => script.flatMap((tx) => tx[job] ?? [])[v - 1] ?? 'none';
  const all = ENTRIES.slice(0, size.entries).map((_, n) => n);
  const missing = (n: number) => size.missing && !n;
  const V = (n: number, t: number) => version(ENTRIES[n]!, t);
  const S = (n: number, v: number) => state(ENTRIES[n]!, v);
  const final = (n: number, e: Entry) => FINAL.includes(S(n, e.v));
  const copy = (w: World): World => ({ ...w, line: w.line.slice(), calls: w.calls.map((x) => ({ ...x })), find: w.find && { ...w.find }, told: w.told.slice(), left: { ...w.left }, c: { ...w.c, heard: { ...w.c.heard }, e: w.c.e.map((e) => ({ ...e })) } });

  // The client.
  const lateNow = (w: World, n: number) => { for (const q of w.calls) if (q.job === n) q.late = true; };
  const takes = (w: World, n: number) => { const e = w.c.e[n]!; lateNow(w, n); e.word = ''; };
  const needs = (e: Entry) => { if (rules.need === 'state' || e.seen) e.must = true; };
  function lineEnds(w: World) {
    for (const n of all) { lateNow(w, n); const e = w.c.e[n]!; if (e.word === 'plain') e.word = 'timed'; }
    Object.assign(w.c, { line: 'none', waits: 0, gap: false, needs: false, quiet: 0, said: 0 });
    Object.assign(w, { up: false, mute: false, line: [], hole: -1 });
  }
  function newRights(w: World, r: number) {
    w.c.r = r;
    // A word with its time stays true under other rights.
    for (const n of all) { const e = w.c.e[n]!; lateNow(w, n); if (e.word === 'plain') e.word = ''; e.shown = 0; }
    w.c.list = 0;
    w.c.right = LONG;
  }
  function hint(w: World, n: number, v: number) { const e = w.c.e[n]!; if (v > e.v) { takes(w, n); e.v = v; e.shown = 0; } }
  function operation(w: World, job: Job, t: number) {
    const v = version(job, t);
    if (ENTRIES.includes(job) || state(job, v) !== 'saved' || v <= w.c.heard[job]) return;
    w.c.heard[job] = v;
    (job === 'U' ? [0] : all).forEach((n) => { takes(w, n); w.told[n] = Math.max(w.told[n]!, V(n, t)); });
  }
  function confirms(w: World, age: number, born: number, how: 'answer' | 'first picture' | 'message') {
    if (born >= w.c.refusals && how !== 'message') w.sure = true;
    if (w.c.dark && rules.refused !== 'anything' && (born < w.c.refusals || how === 'message' || (how === 'first picture' && rules.refused === 'an answer only'))) return;
    w.c.dark = false;
    w.c.right = Math.min(w.c.right, age);
  }
  /** A 403 on a read: the values go, and the line too. */
  function refusal(w: World) { w.c.refusals++; w.c.list = 0; w.c.dark = true; w.sure = false; if (rules.refused !== 'anything' && w.c.line !== 'none') lineEnds(w); }
  const fails = (w: World, n: number, seconds = 0) => { const e = w.c.e[n]!; e.must = true; e.wait = Math.max(seconds, step, Math.min(CLOCK.longestWait, CLOCK.firstWait * 2 ** Math.min(e.fails, 9))); e.fails = Math.min(e.fails + 1, 9); };
  const shows = (w: World) => !w.c.dark && (w.c.right < CLOCK.hideValuesAfter || !rules.hides);

  function ask(w: World) {
    const { c } = w;
    const running = () => w.calls.filter((q) => q.age < CLOCK.questionLimit || (q.add && !rules.addLimit));
    const free = (n: number) => c.e[n]!.seen && !c.e[n]!.wait && !running().some((q) => q.job === n) && running().length < 3;
    const goes = (n: number) => { w.calls.push({ job: n, t: -1, r: 0, age: 0, late: false, no: false, born: c.refusals, add: false }); w.asked++; c.e[n]!.since = 0; };
    for (const n of all) {
      const e = c.e[n]!;
      const open = rules.open && c.line !== 'on' && OPEN.includes(S(n, e.v)) && e.since >= CLOCK.askOpenEntriesEvery;
      if (free(n) && (e.must || open || (final(n, e) && (!e.word || (e.word === 'timed' && c.line === 'on'))))) goes(n);
    }
    if (c.right < rules.ask || running().length || (!c.dark && c.right === LONG && c.line === 'wait')) return;
    const seen = all.filter((n) => c.e[n]!.seen && (c.e[n]!.v || rules.right === 'also what the shop does not have'));
    const who = rules.right === 'the first' ? seen.slice(0, 1).find(free) : seen.find(free);
    if (who !== undefined) goes(who);
  }
  function answer(w: World, i: number) {
    const [q] = w.calls.splice(i, 1) as [Call];
    const n = q.job;
    const e = w.c.e[n]!;
    if (q.no) { refusal(w); if (q.age < CLOCK.questionLimit) fails(w, n); return; }
    const v = V(n, q.t);
    w.told[n] = Math.max(w.told[n]!, v);
    if (!v) {
      const inTime = !q.late && !q.add && q.age < CLOCK.questionLimit;
      if (rules.nulls && inTime) confirms(w, q.age, q.born, 'answer');
      if (missing(n)) { Object.assign(e, inTime ? { must: false, wait: 0, fails: 0, since: 0 } : { must: true }); return; }
      // The shop never had it, so the same number goes out again.
      if (!q.late && q.age < CLOCK.questionLimit && !e.v) { e.must = false; e.fails = 0; w.calls.push({ ...q, t: -1, age: 0, add: true, born: w.c.refusals }); } else e.must = true;
      return;
    }
    let late = q.add || q.late || q.age >= CLOCK.questionLimit || v < e.v || q.r < w.c.r;
    if (q.r > w.c.r) { newRights(w, q.r); late = true; if (w.c.line !== 'none') lineEnds(w); }
    w.toldR = Math.max(w.toldR, q.r);
    if (v > e.v) { Object.assign(e, { v, word: '', shown: 0 }); for (const x of w.calls) if (x.job === n) x.late = true; }
    if (q.r === w.c.r && !q.add && q.age < CLOCK.questionLimit) confirms(w, q.age, q.born, 'answer');
    if (late) { e.must = true; return; }
    Object.assign(e, { must: false, wait: 0, fails: 0, since: 0, shown: final(n, e) ? q.r : 0 });
    if (final(n, e)) e.word = w.c.line === 'on' ? 'plain' : 'timed';
  }
  function hears(w: World) {
    const m = w.line.shift()!;
    const { c } = w;
    w.last = 0;
    if (c.gap) { all.forEach((n) => { takes(w, n); w.told[n] = Math.max(w.told[n]!, V(n, Math.max(0, w.hole))); }); Object.assign(c, { gap: false, needs: true, waits: 0 }); w.hole = -1; }
    w.past = Math.max(w.past, m.k === 'job' ? m.t - 1 : m.t);
    if (m.k === 'picture') {
      if (m.r < c.r) return lineEnds(w);
      if (m.r > c.r) { newRights(w, m.r); w.toldR = m.r; }
      const first = c.line === 'wait';
      Object.assign(c, { line: 'on', needs: false, quiet: 0 });
      if (first) c.said = 0;
      for (const n of all) {
        const v = V(n, m.t);
        const e = c.e[n]!;
        if (v && !(m.out && !OPEN.includes(S(n, v)))) { w.told[n] = Math.max(w.told[n]!, v); hint(w, n, v); } else if (e.v) needs(e);
        lateNow(w, n);
        if (e.word === 'plain') takes(w, n);
      }
      for (const job of ['U', 'R'] as const) operation(w, job, m.t);
      confirms(w, 0, c.lineBorn, first ? 'first picture' : 'message');
    } else {
      c.quiet = 0;
      if (m.k === 'job') {
        const n = ENTRIES.indexOf(m.job);
        if (n >= 0 && n < size.entries) { w.told[n] = Math.max(w.told[n]!, V(n, m.t)); hint(w, n, V(n, m.t)); } else operation(w, m.job, m.t);
      }
      if (c.line === 'on') confirms(w, 0, c.lineBorn, 'message');
    }
    if (c.needs && w.up && !w.mute && !w.line.some((x) => x.k === 'picture')) w.line.push({ k: 'picture', job: 'J', t: w.t, r: w.r, out: false });
  }
  /** One step of every clock. */
  function tick(w: World) {
    const { c } = w;
    const on = (x: number) => Math.min(LONG, x + step);
    w.since = w.since < 0 ? -1 : on(w.since); w.last = on(w.last); c.right = on(c.right);
    for (const q of w.calls) {
      const before = q.age;
      q.age = on(q.age);
      if (before < CLOCK.questionLimit && q.age >= CLOCK.questionLimit) { if (q.add) { if (rules.addLimit) c.e[q.job]!.must = true; } else fails(w, q.job); }
    }
    w.calls = w.calls.filter((q) => q.age < CLOCK.questionLimit + 2 * step || (q.add && !rules.addLimit));
    for (const e of c.e) { e.wait = Math.max(0, e.wait - step); e.since = Math.min(CLOCK.askOpenEntriesEvery, e.since + step); }
    if (c.line === 'none') return;
    c.quiet = on(c.quiet); c.said = on(c.said);
    if ((c.line === 'wait' || c.needs) && (c.waits += step) >= CLOCK.pictureLimit) return lineEnds(w);
    if (c.line === 'on' && c.quiet >= CLOCK.lostAfter && rules.silence) return lineEnds(w);
    if (c.line === 'on' && c.said >= CLOCK.hereEvery) { c.said = 0; if (w.up && !w.mute) w.line.push({ k: 'beat', job: 'J', t: w.t, r: w.r, out: false }); }
  }
  /** The client goes to the door. A person who may not come in gets a 403 there too. */
  function opens(w: World, out: boolean) {
    if (w.no) return refusal(w);
    Object.assign(w.c, { line: 'wait', waits: 0, quiet: 0, said: 0, lineBorn: w.c.refusals });
    Object.assign(w, { up: true, mute: false, line: [{ k: 'picture', job: 'J', t: w.t, r: w.r, out }] });
  }

  // The world around it.
  const begin = (): World => {
    const w: World = {
      t: size.start, r: 1, no: false, up: true, mute: false, line: [{ k: 'picture', job: 'J', t: size.start, r: 1, out: false }], calls: [], find: undefined, hole: -1, past: 0, told: all.map((n) => V(n, size.start)), toldR: 1, sure: true, since: -1, last: 0, asked: 0,
      left: { ticks: size.ticks, breaks: size.breaks, silent: size.silent, lost: size.lost, rights: size.rights, refused: size.refused, busy: size.busy, away: size.away, restarts: size.restarts, lists: size.lists, looks: size.looks, quiet: size.quiet },
      c: { r: 1, line: 'wait', lineBorn: 0, waits: 0, needs: false, gap: false, quiet: 0, said: 0, right: LONG, dark: false, refusals: 0, heard: { J: 0, K: 0, U: 0, R: 0 }, list: 0, listBorn: 0, e: all.map((n) => ({ v: V(n, size.start), word: '', shown: 0, must: !!missing(n), wait: 0, fails: 0, since: 0, seen: true })) },
    };
    if (size.adds) w.calls.push({ job: 0, t: -1, r: 0, age: 0, late: false, no: false, born: 0, add: true });
    ask(w);
    return w;
  };
  /** The database answers this call now. An add_job puts J into the shop. */
  function replies(w: World, q: Call) {
    if (q.add && !V(0, w.t)) { w.t = 1; if (w.up && !w.mute) w.line.push({ k: 'job', job: 'J', t: 1, r: w.r, out: false }); }
    Object.assign(q, { t: w.t, r: w.r, no: w.no && !q.add });
  }
  function grows(w: World) { const jobs = Object.keys(script[w.t]!) as Job[]; w.t++; if (w.up && !w.mute) for (const job of jobs) w.line.push({ k: 'job', job, t: w.t, r: w.r, out: false }); }

  function next(from: World): { say: string; to: World }[] {
    const ways: { say: string; to: World }[] = [];
    const can = (say: string, change: (w: World) => void, cost?: keyof Budget) => {
      if (cost && !from.left[cost]) return;
      const w = copy(from);
      if (cost) w.left[cost]--;
      change(w);
      ask(w);
      ways.push({ say, to: w });
    };
    const { c } = from;
    if (from.t < script.length && !(size.adds && !from.t)) can(`database: ${Object.entries(script[from.t]!).map((x) => x.join(' is ')).join(', ')}`, grows);
    can('the person gets other rights, and the machine closes the line', (w) => { w.r++; w.since = 0; w.up = false; }, 'rights');
    if (!from.no) can('the person may not come in any more', (w) => { w.no = true; w.since = 0; w.up = false; }, 'refused');
    if (from.no && from.since < 0) return ways;
    if (from.no) can('the person may come in again', (w) => { w.no = false; w.since = -1; });
    if (from.up && !from.mute) can('the line falls silent', (w) => { w.mute = true; }, 'silent');
    const word = from.line[0];
    if (word) {
      const say = `${word.k === 'job' ? `the message: ${word.job} is ${state(word.job, version(word.job, word.t))}` : word.k === 'beat' ? 'the answer to here' : `a picture of moment ${word.t}${word.out ? ' without what is settled' : ''}`}`;
      can(`arrives: ${say}`, hears);
      can(`lost: ${say}`, (w) => { w.line.shift(); w.c.gap = true; w.hole = Math.max(w.hole, word.t); }, 'lost');
    } else if (!from.up && c.line !== 'none') can('the line ends', lineEnds);
    if (c.line !== 'none') can('the line breaks', lineEnds, 'breaks');
    else if (!size.noLine) for (const out of size.out ? [false, true] : [false]) can(`client: goes to the door${out ? ', and the picture leaves out what is settled' : ''}`, (w) => opens(w, out));
    can('the app is closed and opened', (w) => {
      lineEnds(w);
      Object.assign(w, { calls: [], find: undefined });
      Object.assign(w.c, { list: 0, right: LONG });
      for (const e of w.c.e) Object.assign(e, { shown: 0, wait: 0, fails: 0 })
    }, 'restarts');
    if (!from.find) can('client: looks for a record', (w) => { w.find = { t: -1, r: 0, asked: w.c.r, born: w.c.refusals }; }, 'lists');
    else if (from.find.t < 0) { if (!from.no) can('database: gives the list of records', (w) => { Object.assign(w.find!, { t: w.t, r: w.r }); }); }
    else can(`arrives: the list of records, read under rights ${from.find.r}`, (w) => { const f = w.find!; w.find = undefined; if (!rules.lists || (f.asked === w.c.r && f.born === w.c.refusals)) Object.assign(w.c, { list: f.r, listBorn: f.born }); });
    all.forEach((n) => { if (!c.e[n]!.seen) can(`the person sees ${ENTRIES[n]!}`, (w) => { w.c.e[n]!.seen = true; }); else can(`${ENTRIES[n]!} is not on the screen any more`, (w) => { w.c.e[n]!.seen = false; }, 'looks'); });
    from.calls.forEach((q, i) => {
      const name = `${q.add ? 'add_job' : 'the question'} about ${ENTRIES[q.job]!}`;
      if (q.t < 0) {
        can(`database: answers ${name}`, (w) => replies(w, w.calls[i]!));
        can(`503: ${name}`, (w) => { w.calls.splice(i, 1); fails(w, q.job); }, 'busy');
        if (!q.add) can(`503, and come back in 10 minutes: ${name}`, (w) => { w.calls.splice(i, 1); fails(w, q.job, 600); }, 'away');
        can(`lost: ${name}`, (w) => { w.calls[i]!.t = -2; }, 'quiet');
      } else can(`arrives: the answer to ${name}: ${q.no ? 403 : `${S(q.job, V(q.job, q.t))}, rights ${q.r}`}${q.late || q.age >= CLOCK.questionLimit ? ' (late)' : ''}`, (w) => answer(w, i));
    });
    if (from.left.ticks) can(`${step} seconds go by`, tick, 'ticks');
    return ways;
  }

  function broken(w: World): Broken | undefined {
    const { c } = w;
    for (const n of all) {
      const e = c.e[n]!;
      if (!e.word || !final(n, e)) continue;
      if (w.told[n] !== e.v) return 'a';
      if (e.word === 'plain' && (c.line !== 'on' || V(n, w.past) > e.v || (w.last > CLOCK.lostAfter && V(n, w.t) !== e.v))) return 'w';
    }
    const values = [...c.e.map((e) => e.shown), c.list].filter((r) => r);
    if (values.length && !c.dark && (c.right < CLOCK.hideValuesAfter || !rules.hides)) {
      if (values.some((r) => r < w.toldR) || !w.sure || (c.list && c.listBorn < c.refusals)) return 'c';
      if ((w.no || values.some((r) => r < w.r)) && w.since > CLOCK.hideValuesAfter && w.last > CLOCK.hideValuesAfter) return 'c';
    }
  }
  /** Nothing disturbs any more, and the shop answers at once. Plays the clock until the client is at rest, and says what is still wrong. */
  function rests(from: World, seconds = 150): string | undefined {
    const w = copy(from);
    if (w.no) { w.no = false; w.since = -1; for (const q of w.calls) if (q.t < 0 && q.t > -2) q.t = -1; }
    for (const e of w.c.e) { e.seen = true; }
    const now = () => {
      for (let n = 0; n < 60; n++) {
        ask(w);
        if (w.line.length) { hears(w); continue; }
        if (!w.up && w.c.line !== 'none') { lineEnds(w); continue; }
        const i = w.calls.findIndex((q) => q.t > -2 && q.age < CLOCK.questionLimit);
        if (i < 0) return;
        if (w.calls[i]!.t < 0) replies(w, w.calls[i]!);
        answer(w, i);
      }
    };
    for (let s = 0; s <= seconds; s += step) { now(); tick(w); if (w.c.line === 'none' && !size.noLine) opens(w, size.out); }
    now();
    for (const n of all) {
      const e = w.c.e[n]!;
      // The shop said when this one may be asked again, and that is later.
      if (e.wait || missing(n)) continue;
      if (e.v !== V(n, w.t) || !e.v) return `${ENTRIES[n]!} stays at version ${e.v}`;
      if (final(n, e) && e.word !== (w.c.line === 'on' ? 'plain' : 'timed')) return `${ENTRIES[n]!} has no proof`;
    }
    return shows(w) ? undefined : 'the values stay hidden';
  }
  const key = (w: World) => {
    const { c } = w;
    return JSON.stringify([w.t, w.r, +w.no, +w.up, +w.mute, w.line.map((x) => [x.k, x.job, x.t, x.r, +x.out]), w.calls.map((q) => [q.job, q.t, q.r, q.age, +q.late, +q.no, +(c.refusals > q.born), +q.add]), w.find && [w.find.r, w.find.t < 0, w.find.asked, +(c.refusals > w.find.born)], w.told, w.toldR, +w.sure, w.hole, w.past,
      w.since < 0 ? -1 : Math.min(w.since, CLOCK.hideValuesAfter + step), Math.min(w.last, CLOCK.hideValuesAfter + step), Object.values(w.left), c.r, c.line, +(c.refusals > c.lineBorn && c.line !== 'none'), c.waits, +c.needs, +c.gap, c.quiet, c.said, c.right === LONG ? LONG : Math.min(c.right, CLOCK.hideValuesAfter), +c.dark, c.heard, c.list, +(c.list > 0 && c.refusals > c.listBorn),
      c.e.map((e) => [e.v, e.word, e.shown, +e.must, e.wait, e.fails, e.since, +e.seen])]);
  };
  return { begin, next, broken, rests, key, ask, tick, hears, answer, replies, opens, shows };
}

/** Goes every way from the beginning, the short ones first, and gives the shortest order to each promise that breaks. With `until` it stops when that one broke. */
export function everyWay(size: Size, rules: Rules, until?: Broken, room = 400_000): { situations: number; reds: Partial<Record<Broken, { why: string; steps: string[] }>> } {
  const { begin, next, broken, rests, key } = model(size, rules);
  const first = begin();
  const came = new Map<string, { before: string; say: string } | undefined>([[key(first), undefined]]);
  const reds: Partial<Record<Broken, { why: string; steps: string[] }>> = {};
  let now: [string, World][] = [[key(first), first]];
  while (now.length) {
    const then: [string, World][] = [];
    for (const [id, w] of now) for (const { say, to } of next(w)) {
      const k = key(to);
      if (came.has(k)) continue;
      came.set(k, { before: id, say });
      if (came.size > room) throw new Error(`more than ${room} situations`);
      const why = broken(to);
      const stays = why ? undefined : rests(to);
      const red = why ?? (stays ? 'b' : undefined);
      if (!red) { then.push([k, to]); continue; }
      if (reds[red]) continue;
      const steps = [say];
      for (let at = came.get(id); at; at = came.get(at.before)) steps.unshift(at.say);
      reds[red] = { why: stays ?? '', steps };
      if (red === until) return { situations: came.size, reds };
    }
    now = then;
  }
  return { situations: came.size, reds };
}

/** One way only, second by second: every answer of the database and of the machine takes `slow` seconds. Says for how many seconds the values were hidden after they first stood there, and how many questions went out. */
export function steady(slow: number, line: boolean, rules: Rules, seconds = 600): { hidden: number; questions: number } {
  const size: Size = { script: [{ J: 'saved' }], start: 1, entries: 1, adds: false, noLine: !line, out: false, missing: false, step: 1, ticks: 0, breaks: 0, silent: 0, lost: 0, rights: 0, refused: 0, busy: 0, away: 0, restarts: 0, lists: 0, looks: 0, quiet: 0 };
  const m = model(size, rules);
  const w = m.begin();
  if (!line) { w.line = []; w.up = false; w.c.line = 'none'; m.ask(w); }
  let hidden = 0;
  let began = false;
  let before = 0;
  let came: number[] = [];
  for (let s = 0; s < seconds; s++) {
    while (came.length < w.line.length) came.push(s + (began ? slow : 0));
    for (; w.line.length && came[0]! <= s; came = came.slice(1)) m.hears(w);
    for (let i = w.calls.length - 1; i >= 0; i--) { const q = w.calls[i]!; if (q.t < 0) m.replies(w, q); if (q.age >= slow) m.answer(w, i); }
    m.ask(w);
    if (began && !m.shows(w)) hidden++;
    if (!began && m.shows(w) && w.c.e[0]!.shown) { began = true; before = w.asked; }
    m.tick(w);
  }
  return { hidden: began ? hidden : seconds, questions: w.asked - before };
}
