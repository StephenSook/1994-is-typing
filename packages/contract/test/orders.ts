// Every order in which the words about the entries of a shop can reach a client: docs/plan/CONTRACT.md, "Only an answer to `read_job` proves".
// The world in this file is honest and knows the true moment of each word. The client does not. What has to hold is judged by what the world knows, never by what the client believes.

/** What a client does with a word. Each name is one sentence of the contract that can be taken back, to see what it is good for. */
export type Rules = {
  /** Only a read_job that is not late shows Saved or Undone. Or the answer to add_job does it too, or a word of the line. */
  proof: 'read_job' | 'every answer' | 'line too';
  /** A higher version of an entry makes the answers about it late. */
  news: boolean;
  /** A moment in which the client may have missed a word makes every answer late and takes every proof: a gap, an unreadable frame, a line that ended. */
  missed: boolean;
  /** A picture does the same, and what it does not name is not said any more. */
  picture: boolean;
  /** A saved undo does it to its target, or to every entry when nobody knows the target. */
  undo: 'target or all' | 'target' | 'nothing';
  /** A saved restore does it to every entry. */
  restore: boolean;
  /** An undo or a restore counts once for each version of it that says saved. */
  once: 'each version' | 'each job' | 'every word';
  /** A refusal that says that the entry is not saved any more does it to this entry. */
  notSaved: boolean;
  /** Two different receipts of one version and one right mean "could not tell". The late one is compared too. */
  compares: 'late too' | 'on time' | 'no';
  /** Two receipts of one version are forgotten only with a higher version. Or the next good answer ends the doubt. */
  doubt: 'a higher version' | 'a good answer';
  /** An entry that the last picture did not name is asked about, also when it stands at "could not tell". */
  unnamed: boolean;
  /** Other rights take every value and every proof away, and make every answer late that began before. */
  rights: boolean;
  /** A 401 or a 410 ends the session: what the shop gave goes, and every answer of it is thrown away. */
  session: boolean;
  /** At most one read_job for one entry is on its way. With two, a late answer without news makes the other one late too. */
  questions: 1 | 2;
  /** A read_job has a time limit, and an answer after it is late. */
  limit: 'late' | 'counts' | 'none';
  /** A picture that the client asked for has one too, and then the line is replaced. */
  pictureLimit: boolean;
  /** While there is no line, a final word stands only with the time of its proof, also a new one. */
  offline: 'with its time' | 'a new one is plain' | 'plain';
  /** Without a line and without a confirmation of the right in 30 seconds the values are hidden. */
  hides: boolean;
};

/** What happens in the database, one transaction after the other. Each one changes some jobs, and its messages go out in every order. J is the entry of this client, K another one on its screen, U the undo of J, R and Q two restores. */
export type Job = 'J' | 'K' | 'U' | 'R' | 'Q';
export type Script = readonly Partial<Record<Job, string>>[];
type Budget = { reads: number; pictures: number; breaks: number; lost: number; slow: number; hints: number; unreadable: number; hurt: number; twisted: number; ends: number; refusals: number; ages: number; restarts: number };
/** rights: the highest number that comes. shared: another phone made the job of the same draft. blind: nobody can read the target of an undo. together: how many questions may be on their way at once. also: undos and restores that stand on the screen too. local: the practice copy, where the worker that keeps the book is at the other end of the line. */
export type Size = Budget & { script: Script; rights: number; shared: boolean; blind: boolean; together: number; also: readonly Job[]; local: boolean };
/** a: a final word never stands against a word that arrived, also not with its time. b: it ends with the truth. c: no value that the person may not see. e: a final word comes only from a read_job with nothing in between. w: a final word without a time never stands when the client may have missed something. */
export type Broken = 'a' | 'b' | 'c' | 'e' | 'w';
export type Red = { broken: Broken; steps: string[] };

const JOBS: readonly Job[] = ['J', 'K', 'U', 'R', 'Q'];
const NAME: Record<Job, string> = { J: 'the entry', K: 'the other entry', U: 'the undo', R: 'the restore', Q: 'the second restore' };
const OPEN = ['waiting', 'typing', 'checking'];
/** A wrong one of these two makes somebody type a customer again, or not at all. */
const FINAL = ['saved', 'undone'];

/** t: the moment in the database, which is the number of transactions until then. out: the jobs that a picture leaves out. */
type Word = { k: 'job' | 'picture'; job: number; t: number; r: number; out: number };
/** t: the moment of the answer, -1 before it. late: what the client believes. old: what the world knows. c: which receipt, 2 is one that nobody can read. dead: of a session that ended. */
type Call = { job: number; t: number; r: number; c: number; late: boolean; old: boolean; over: boolean; gone: boolean; dead: boolean };
/** What stands on the screen: "checking again", the state with the time of its proof ("Saved at 10:32"), or the plain state. */
const enum On { asks, timed, plain }
/** cannot: 1 two receipts under this version, 2 one that nobody can read. shown: the rights under which its values came, 0 without values. print: rights and receipt of what the client compares with, 0 without one. must: the last picture did not name it, and nobody has answered since. */
type Entry = { v: number; on: On; cannot: 0 | 1 | 2; shown: number; print: number; must: boolean };
/** need: 1 the client asked for a picture, 2 it waits for the first one of a line. out: nobody is signed in. */
type Client = { e: Entry[]; heard: number[]; r: number; need: 0 | 1 | 2; gap: boolean; mine: boolean; out: boolean };
type World = {
  t: number; r: number; open: boolean; line: Word[]; calls: Call[]; send: Call | undefined; me: Client; left: Budget; calm: boolean;
  /** The picture that the client asked for does not come. */
  deaf: boolean;
  /** The newest version of each job in a word that arrived, or whose loss the client noticed. */
  told: number[]; toldR: number;
  /** Everything up to this moment has reached the client on the line, or the client knows that it may have missed it. */
  past: number;
  /** The newest moment in a word that was lost and not noticed yet, -1 without one. */
  hole: number;
  /** What the newest readable receipt of each job was, and the version of which two different ones came. */
  seen: number[]; twist: number[];
  /** Something has just come onto the screen that may not be there. */
  wrong: '' | 'e' | 'c';
};

const NOBODY: Entry = { v: 0, on: On.asks, cannot: 0, shown: 0, print: 0, must: false };
const NOTHING: Budget = { reads: 0, pictures: 0, breaks: 0, lost: 0, slow: 0, hints: 0, unreadable: 0, hurt: 0, twisted: 0, ends: 0, refusals: 0, ages: 0, restarts: 0 };

export function model(size: Size, rules: Rules) {
  const { script } = size;
  /** The states of each job, and its version after each transaction. */
  const states = JOBS.map((job) => script.flatMap((tx) => tx[job] ?? []));
  const versions = JOBS.map((job) => { let v = 0; return [0, ...script.map((tx) => (v += +(job in tx)))]; });
  const at = (job: number, t: number) => versions[job]![t]!;
  const state = (job: number, v: number) => states[job]![v - 1] ?? 'none';
  const isFinal = (job: number, v: number) => FINAL.includes(state(job, v));
  /** What stands on the screen. */
  const followed = JOBS.flatMap((job, n) => (states[n]!.length && (n < 2 || size.also.includes(job)) ? [n] : []));
  const operations = [2, 3, 4].filter((job) => states[job]!.length);
  const lineGives = rules.proof === 'line too' || size.local;

  const screen = (me: Client, job: number) => { const e = me.e[job]!; return e.cannot ? 'could not tell' : e.on === On.asks ? 'checking again' : state(job, e.v); };
  /** A final word stands there, with its time or without. */
  const says = (me: Client, job: number) => { const e = me.e[job]!; return !e.cannot && e.on !== On.asks && isFinal(job, e.v); };
  const plain = (me: Client, job: number) => says(me, job) && me.e[job]!.on === On.plain;
  /** A line counts only after its first picture. */
  const down = (w: World) => w.me.need === 2;

  // The client. `late` are the entries whose answers on their way are late now.
  type Heard = { me: Client; late: number[] };
  const change = (me: Client, job: number, e: Partial<Entry>): Client => ({ ...me, e: me.e.map((x, n) => (n === job ? { ...x, ...e } : x)) });
  /** Takes the proof of these entries away. What is not final stays as it is. */
  const back = (me: Client, jobs: number[]): Client => jobs.reduce((m, job) => (says(m, job) ? change(m, job, { on: On.asks }) : m), me);

  /** The state and the version of an entry from a word that proves nothing. On the line, what is not final stands on the screen at once. */
  function hint(me: Client, job: number, v: number, line: boolean): Heard {
    const e = me.e[job]!;
    if (v < e.v || (v === e.v && (e.cannot || !line))) return { me, late: [] };
    const on = line && (lineGives || !isFinal(job, v)) ? On.plain : On.asks;
    if (v === e.v) return { me: on === On.plain ? change(me, job, { on }) : me, late: [] };
    return { me: change(me, job, { ...NOBODY, v, on }), late: rules.news ? [job] : [] };
  }
  /** The client learns the version of an undo or a restore. */
  function operation(me: Client, job: number, v: number): Heard {
    if (job < 2 || state(job, v) !== 'saved') return { me, late: [] };
    const known = me.heard[job - 2]!;
    if (rules.once === 'each version' ? v <= known : rules.once === 'each job' && known) return { me, late: [] };
    const others = followed.filter((n) => n !== job);
    const touched = job > 2 ? (rules.restore ? others : []) : rules.undo === 'nothing' ? [] : !size.blind ? [0] : rules.undo === 'target' ? [] : others;
    return { me: back({ ...me, heard: me.heard.map((x, n) => (n === job - 2 ? Math.max(x, v) : x)) }, touched), late: touched };
  }
  const moment = (me: Client): Heard => (rules.missed ? { me: back(me, followed), late: followed } : { me, late: [] });
  /** A word with its time stays true under other rights. */
  const newRights = (me: Client, r: number): Client => { const now = back(me, followed.filter((job) => plain(me, job))); return { ...now, r, e: now.e.map((e) => ({ ...e, shown: 0, print: 0, ...(e.cannot === 2 && { cannot: 0 as const, on: On.asks }) })) }; };

  function hears(before: Client, w: Word | 'beat' | 'unreadable'): Heard {
    /** A client without a first picture still waits for that one. */
    const wants = before.need === 2 ? 2 : 1;
    if (w === 'unreadable') return moment({ ...before, gap: false, need: wants });
    if (w !== 'beat' && w.k === 'picture') {
      let me: Client = { ...(before.gap ? moment(before).me : before), gap: false, need: 0 };
      if (w.r > me.r) me = rules.rights ? newRights(me, w.r) : { ...me, r: w.r };
      for (const job of followed) {
        const out = w.out & (1 << job) || !at(job, w.t);
        if (!out) me = hint(me, job, at(job, w.t), true).me;
        if (size.local || !rules.picture) continue;
        if (out && rules.unnamed && me.e[job]!.v) me = change(me, job, { must: true });
        // A word with its time stays. It says nothing about what came after it.
        if (says(me, job)) { if (me.e[job]!.on === On.plain) me = back(me, [job]); } else if (out && !me.e[job]!.cannot && (me.e[job]!.v || (!job && me.mine))) me = change(me, job, { on: On.asks });
      }
      const late = new Set(rules.picture || before.gap ? followed : []);
      for (const job of operations) if (!(w.out & (1 << job)) && at(job, w.t)) { const now = operation(me, job, at(job, w.t)); me = now.me; now.late.forEach((n) => late.add(n)); }
      return { me, late: [...late] };
    }
    const missed = before.gap ? moment({ ...before, gap: false, need: wants }) : { me: before, late: [] };
    if (w === 'beat') return missed;
    const now = followed.includes(w.job) ? hint(missed.me, w.job, at(w.job, w.t), true) : { me: missed.me, late: [] };
    const more = operation(now.me, w.job, at(w.job, w.t));
    return { me: more.me, late: [...missed.late, ...now.late, ...more.late] };
  }

  /** The answer of a read_job, or of add_job, which proves nothing. */
  function answer(before: Client, c: Call, proves: boolean, offline: boolean): Heard {
    const { job } = c;
    const v = at(job, c.t);
    let me = before;
    const late = !proves || c.late || (rules.rights && v > 0 && c.r !== me.r);
    const all = new Set<number>();
    if (v && c.r > me.r) { me = rules.rights ? newRights(me, c.r) : { ...me, r: c.r }; if (rules.rights) followed.forEach((n) => all.add(n)); }
    const dropped = rules.rights && c.r < me.r;
    const told = (heard: Client): Heard => { const more = v ? operation(heard, job, v) : { me: heard, late: [] }; return { me: more.me, late: [...all, ...more.late] }; };
    if (!v) {
      if (late) return { me, late: rules.questions === 2 ? [job] : [] };
      return { me: change(me, job, { ...NOBODY, on: On.plain }), late: [job] };
    }
    const e = me.e[job]!;
    if (v < e.v) return told(me);
    const print = c.r + 4 * c.c;
    const other = v === e.v && proves && c.c < 2 && !dropped && e.print > 0 && e.print % 4 === c.r && e.print !== print;
    if (v > e.v) { all.add(job); me = change(me, job, { ...NOBODY, v }); }
    if (other && (rules.compares === 'late too' || (rules.compares === 'on time' && !late))) { all.add(job); return told(change(me, job, { cannot: 1, shown: 0, ...(!late && { must: false }) })); }
    if (proves && c.c < 2 && !dropped && (rules.compares === 'late too' || !late)) me = change(me, job, { print });
    if (late) { if (rules.questions === 2) all.add(job); if (!rules.news) all.delete(job); return told(me); }
    if (v === e.v && e.cannot === 1 && rules.doubt === 'a higher version') return told(change(me, job, { must: false }));
    if (c.c === 2 && isFinal(job, v)) return told(change(me, job, { on: On.plain, cannot: 2, shown: 0, must: false }));
    return told(change(me, job, { on: offline && isFinal(job, v) && rules.offline === 'with its time' ? On.timed : On.plain, cannot: 0, shown: c.c < 2 ? c.r : 0, must: false }));
  }

  /** The client asks by itself only about what it cannot say. */
  function asks(w: World, job: number): boolean {
    const e = w.me.e[job]!;
    if (size.local || w.me.out || (!e.must && (e.cannot || e.on === On.plain)) || (e.on === On.timed && w.me.need === 2) || !(e.v || (job === 0 && w.me.mine && !w.send))) return false;
    const all = w.calls.filter((c) => !c.over);
    const waits = all.filter((c) => c.job === job);
    return all.length < size.together && (rules.questions === 1 ? !waits.length : waits.length < 2 && waits.every((c) => c.late));
  }
  /** In the practice copy there is no read_job: the client asks the worker for a picture. */
  const needs = (w: World) => w.me.need > 0 || (size.local && followed.some((job) => w.me.e[job]!.v > 0 && w.me.e[job]!.on !== On.plain));

  // The world around it.
  const fresh = (job: number): Call => ({ job, t: -1, r: 0, c: 0, late: false, old: false, over: false, gone: false, dead: false });
  const spend = (w: World, what: keyof Budget): World => ({ ...w, left: { ...w.left, [what]: w.left[what] - 1 } });
  const mark = (w: World, late: number[], old: number[]): World => {
    if (!late.length && !old.length) return w;
    const one = (c: Call): Call => (c.gone ? c : { ...c, late: c.late || late.includes(c.job), old: c.old || old.includes(c.job) });
    // What comes about the number of the other phone is not counted for a call that went out with another number.
    return { ...w, calls: w.calls.map(one), send: w.send && (size.shared ? { ...w.send, old: true } : one(w.send)) };
  };
  /** old: the entries whose answers on their way are old now. proof: the entry of which this word may give a final word. */
  function after(w: World, { me, late }: Heard, old: number[], proof = -1, dead = false): World {
    const wrong = dead && me !== w.me && followed.some((job) => me.e[job]!.shown) ? 'c'
      : followed.some((job) => job !== proof && says(me, job) && (!says(w.me, job) || me.e[job]!.v !== w.me.e[job]!.v || me.e[job]!.on > w.me.e[job]!.on)) ? 'e' : '';
    return mark({ ...w, me, wrong }, late, old);
  }
  const tell = (w: World, jobs: number[], t: number, r: number): World => ({ ...w, told: w.told.map((v, job) => (jobs.includes(job) ? Math.max(v, at(job, t)) : v)), toldR: Math.max(w.toldR, r) });
  /** The entries that an undo or a restore is about, in the truth. */
  const touches = (job: number, t: number) => (job < 2 || state(job, at(job, t)) !== 'saved' ? [] : job === 2 ? [0] : followed.filter((n) => n !== job));

  const orders = <T>(list: T[]): T[][] => (list.length < 2 ? [list] : list.flatMap((x, i) => orders(list.filter((_, n) => n !== i)).map((rest) => [x, ...rest])));
  const sent = script.map((tx) => orders(JOBS.flatMap((job, n) => (job in tx ? [n] : []))));
  function grows(w: World): { say: string; to: World }[] {
    const tx = script[w.t]!;
    return (w.open ? sent[w.t]! : [[]]).map((jobs) => ({
      say: `database: ${Object.entries(tx).map(([job, x]) => `${NAME[job as Job]} is ${x}`).join(', ')}${jobs.length > 1 ? ` (messages: ${jobs.map((n) => JOBS[n]).join(' ')})` : ''}`,
      to: { ...w, t: w.t + 1, line: [...w.line, ...jobs.map((job): Word => ({ k: 'job', job, t: w.t + 1, r: w.r, out: 0 }))] },
    }));
  }
  function pictures(w: World): { say: string; word: Word }[] {
    const settled = size.local ? [] : JOBS.flatMap((_, n) => (at(n, w.t) && !OPEN.includes(state(n, at(n, w.t))) ? [n] : []));
    const masks = new Set([0, ...followed.filter((n) => settled.includes(n)).map((n) => 1 << n), settled.reduce((m, n) => m | (1 << n), 0)]);
    return [...masks].map((out) => ({ say: `a picture${out ? ` without ${JOBS.filter((_, n) => out & (1 << n)).join(' ')}` : ''}`, word: { k: 'picture', job: 0, t: w.t, r: w.r, out } }));
  }
  const WORD = (w: Word) => (w.k === 'picture' ? `a picture of moment ${w.t}${w.out ? ` without ${JOBS.filter((_, n) => w.out & (1 << n)).join(' ')}` : ''}` : `the message: ${NAME[JOBS[w.job]!]} is ${state(w.job, at(w.job, w.t))}`);

  /** Everything that can happen next. */
  function next(from: World): { say: string; to: World }[] {
    const w = from.wrong ? { ...from, wrong: '' as const } : from;
    const all: { say: string; to: World }[] = [];
    const can = (say: string, to: World) => { all.push({ say, to }); };
    const { left, me } = w;
    const put = (i: number, more: Partial<Call>, to = w): World => ({ ...to, calls: to.calls.map((x, n) => (n === i ? { ...x, ...more } : x)) });
    const without = (i: number): World => ({ ...w, calls: w.calls.filter((_, n) => n !== i) });
    function arrives(c: Call, rest: World, name: string, reads: boolean) {
      const v = at(c.job, c.t);
      const old = c.old || c.dead || c.r < w.toldR;
      let to = rest;
      if (!c.dead) {
        to = tell(tell(rest, v ? [c.job] : [], c.t, c.r), touches(c.job, c.t), c.t, 0);
        const [seen, now] = [w.seen[c.job]!, 64 * v + 4 * c.r + c.c];
        if (reads && v && c.c < 2 && c.r >= w.toldR && now >> 2 >= seen >> 2) to = { ...to, seen: to.seen.map((x, job) => (job === c.job ? now : x)), twist: to.twist.map((x, job) => (job === c.job && now >> 2 === seen >> 2 && now !== seen ? v : x)) };
      }
      const news = v > w.told[c.job]! || (!v && !old) ? [c.job] : [];
      // An undo or a restore that the client hears of for the first time is news about other entries.
      const others = c.dead || c.job < 2 || v <= w.told[c.job]! ? [] : touches(c.job, c.t);
      can(`arrives: the answer to ${name}${c.dead ? ' of the session before' : c.late ? ' (late)' : ''}${c.over ? ', after its time' : ''}: ${v ? `${state(c.job, v)} ${v}` : 'null'}${c.c ? (c.c === 2 ? ', a receipt that nobody can read' : ', another receipt') : ''}`,
        after(to, answer(me, c, reads || rules.proof !== 'read_job', down(w)), c.dead ? [] : [...news, ...others, ...(c.r > w.toldR ? followed : [])], old || !reads ? -1 : c.job, c.dead));
    }
    w.calls.forEach((c, i) => { if (c.dead && c.t >= 0) arrives(c, without(i), `the question about ${NAME[JOBS[c.job]!]}`, true); });
    if (me.out) {
      if (!w.calm) can('the person signs in again', { ...w, me: { ...me, out: false, need: 2 } });
      return all;
    }
    const timed = (now: Client): Client => (rules.offline === 'plain' ? now : { ...now, e: now.e.map((e, job) => (plain(now, job) ? { ...e, on: On.timed } : e)) });
    const breaks = (to: World): World => mark({ ...to, open: false, deaf: false, hole: -1, line: [], me: { ...timed(to.me), need: 2, gap: false } }, rules.missed ? followed : [], followed);
    // The first transaction that makes J waits for add_job.
    const waits = w.t < script.length && 'J' in script[w.t]! && !at(0, w.t) && !size.shared;
    if (!w.calm) {
      can('nothing disturbs any more', { ...w, calm: true, left: NOTHING });
      if (w.t < script.length && !waits) all.push(...grows(w));
      if (w.r < size.rights) can(`database: other rights, number ${w.r + 1}, and the machine closes the line`, { ...w, r: w.r + 1, open: false });
      if (left.reads) for (const job of followed) if (!asks(w, job) && w.calls.filter((c) => c.job === job && !c.over).length < rules.questions) can(`client: asks about ${NAME[JOBS[job]!]}`, spend({ ...w, calls: [...w.calls, fresh(job)] }, 'reads'));
      if (!me.mine) can('client: add_job starts', { ...w, send: fresh(0), me: { ...me, mine: true } });
      if (left.pictures && w.open && !w.deaf) for (const p of pictures(w)) {
        can(`machine: sends ${p.say}`, spend({ ...w, line: [...w.line, p.word] }, 'pictures'));
        // The picture is newer than the last messages, so they are not sent any more.
        for (let n = w.line.length - 1; n >= 0 && n >= w.line.length - 3 && w.line[n]!.k === 'job'; n--) can(`machine: sends ${p.say} in the place of the last ${w.line.length - n}`, spend({ ...w, line: [...w.line.slice(0, n), p.word] }, 'pictures'));
      }
      if (left.hints) for (const job of operations) if (!followed.includes(job)) for (let t = 1; t <= w.t; t++) if (JOBS[job]! in script[t - 1]! && state(job, at(job, t)) === 'saved') can(`arrives: an answer about ${NAME[JOBS[job]!]} itself, from moment ${t}`, spend(after(tell(w, touches(job, t), t, 0), operation(me, job, at(job, t)), at(job, t) > me.heard[job - 2]! ? touches(job, t) : []), 'hints'));
      if (left.refusals) for (let t = 1; t <= w.t; t++) if ('J' in script[t - 1]! && state(0, at(0, t)) === 'undone') can(`arrives: a 409 not_saved about the entry, from moment ${t}`, spend(after(tell(w, [0], t, 0), rules.notSaved ? { me: state(0, me.e[0]!.v) === 'saved' ? back(me, [0]) : me, late: [0] } : { me, late: [] }, [0]), 'refusals'));
      if (left.breaks && w.open) can('the line breaks', spend(breaks(w), 'breaks'));
      if (left.restarts) can('the app is closed and opened', { ...spend(breaks(w), 'restarts'), calls: [], send: undefined, seen: none, me: { ...timed(me), need: 2, gap: false, heard: [0, 0, 0], e: timed(me).e.map((e) => ({ ...e, shown: 0, print: 0 })) } });
      if (left.ends) {
        const now = timed(me);
        const own: Entry = { ...now.e[0]!, shown: 0, print: 0 };
        // A word with its time about an own entry stays. Nobody else's entry does.
        const then: Client = rules.session ? { ...now, out: true, need: 0, gap: false, e: now.e.map((_, job) => (job ? NOBODY : own)) } : { ...now, out: true, need: 0, gap: false };
        can('client: a call answers 401 or 410', { ...spend(w, 'ends'), open: false, deaf: false, line: [], hole: -1, send: undefined, calls: rules.session ? [] : w.calls.filter((c) => !c.gone).map((c) => ({ ...c, dead: true })), me: then });
      }
      if (left.ages && down(w)) can('30 seconds without a confirmation', { ...spend(w, 'ages'), me: rules.hides ? { ...me, e: me.e.map((e) => ({ ...e, shown: 0 })) } : me, wrong: !rules.hides && me.e.some((e) => e.shown) ? 'c' : '' });
      if (w.send && w.send.t >= 0) can('lost: the answer to add_job', { ...w, send: undefined, me: me.e[0]!.v ? me : change(me, 0, { on: On.asks }) });
    }
    for (const job of followed) if (asks(w, job)) can(`client: asks about ${NAME[JOBS[job]!]}, because it does not know`, { ...w, calls: [...w.calls, fresh(job)] });
    if (w.open && needs(w) && !me.gap && !w.line.some((x) => x.k === 'picture')) {
      if (!w.deaf) for (const p of pictures(w)) can(`machine: sends ${p.say}, because the client asked for one`, { ...w, line: [...w.line, p.word] });
      if (!w.deaf && left.lost) can('lost: the question for a picture', spend({ ...w, deaf: true }, 'lost'));
      if (w.deaf && rules.pictureLimit) can('client: the time for the picture is over, and it closes the line', breaks(w));
    }
    if (w.open && me.gap && !w.line.length) can('arrives: a beat', after({ ...tell(w, followed, Math.max(0, w.hole), 0), past: Math.max(w.past, w.hole), hole: -1 }, hears(me, 'beat'), followed));
    if (!w.open && !w.line.length) {
      if (!down(w)) can('client: the line has ended', breaks(w));
      else for (const p of pictures(w)) can(`client: opens a new line, with ${p.say}`, mark({ ...w, open: true, line: [p.word] }, [], []));
    }
    w.calls.forEach((c, i) => {
      if (c.dead) return;
      const name = `about ${NAME[JOBS[c.job]!]}`;
      if (c.gone) { if (rules.limit !== 'none') can(`client: the time of the question ${name} is over, and its answer never comes`, without(i)); return; }
      if (left.slow && rules.limit !== 'none' && !c.over) can(`client: the time of the question ${name} is over, and its answer is still on its way`, spend(put(i, { over: true, old: true, late: c.late || rules.limit === 'late' }), 'slow'));
      if (c.t < 0) {
        const v = at(c.job, w.t);
        const reply = `database: answers the question ${name} with ${v ? `${state(c.job, v)} ${v}` : 'null'}`;
        can(reply, put(i, { t: w.t, r: v ? w.r : 0 }));
        if (v && left.twisted) can(`${reply} and another receipt`, spend(put(i, { t: w.t, r: w.r, c: 1 }), 'twisted'));
        if (v && left.hurt) can(`${reply} and a receipt that nobody can read`, spend(put(i, { t: w.t, r: w.r, c: 2 }), 'hurt'));
        return;
      }
      arrives(c, without(i), `the question ${name}`, true);
      if (left.lost) can(`lost: the answer to the question ${name}`, spend(c.over ? without(i) : put(i, { ...fresh(c.job), gone: true }), 'lost'));
    });
    if (w.send && w.send.t < 0) {
      const there = at(0, w.t) ? [{ to: w }] : w.t < script.length && 'J' in script[w.t]! ? grows(w) : [];
      for (const { to } of there) can(`database: takes add_job and answers ${state(0, at(0, to.t))}`, { ...to, send: { ...w.send, t: to.t, r: to.r } });
    } else if (w.send) arrives(w.send, { ...w, send: undefined }, 'add_job', rules.proof === 'every answer' && !w.send.old);
    const first = w.line[0];
    if (first) {
      const rest = { ...w, line: w.line.slice(1) };
      const gap = me.gap ? { ...tell(rest, followed, Math.max(0, w.hole), 0), past: Math.max(w.past, w.hole), hole: -1 } : rest;
      const about = first.k === 'picture' ? followed.filter((n) => !(first.out & (1 << n)) || operations.some((job) => !(first.out & (1 << job)) && at(job, first.t) > me.heard[job - 2]! && touches(job, first.t).includes(n))) : [first.job, ...touches(first.job, first.t)];
      const seen = { ...tell(gap, about, first.t, first.k === 'picture' ? first.r : 0), past: Math.max(gap.past, first.t - +(first.k !== 'picture')) };
      // What makes an answer old, in the truth: news about the entry, a noticed loss, a picture, a new saved undo or restore.
      const old = first.k === 'picture' || me.gap ? followed : [...(at(first.job, first.t) > w.told[first.job]! ? [first.job] : []), ...(first.job > 1 && at(first.job, first.t) > me.heard[first.job - 2]! ? touches(first.job, first.t) : [])];
      can(`arrives: ${WORD(first)}`, after(seen, hears(me, first), old));
      if (left.lost) can(`lost: ${WORD(first)}`, spend({ ...rest, hole: Math.max(w.hole, first.t), me: { ...me, gap: true } }, 'lost'));
      if (left.unreadable) can(`arrives, and nobody can read it: ${WORD(first)}`, spend(after({ ...tell(gap, about, first.t, 0), past: Math.max(gap.past, first.t) }, hears(me, 'unreadable'), followed), 'unreadable'));
    }
    return all;
  }

  function broken(w: World): Broken | undefined {
    const { me } = w;
    for (const job of followed) if (says(me, job) && !me.out && (w.told[job] !== me.e[job]!.v || w.twist[job] === me.e[job]!.v)) return 'a';
    if (!size.local && down(w) && followed.some((job) => plain(me, job))) return 'w';
    if (w.wrong === 'c') return 'c';
    if (w.wrong && !size.local) return 'e';
    for (const job of followed) if (plain(me, job) && at(job, w.past) > me.e[job]!.v) return 'w';
    for (const job of followed) { const e = me.e[job]!; if (e.shown && (e.shown < w.toldR || me.out)) return 'c'; }
    if (me.out && followed.some((job) => job && me.e[job]!.v)) return 'c';
  }
  /** When nothing can happen any more, the screen has to show the truth, and no picture may be missing. An entry that the client never heard of is not on its screen. Without a session nobody can be asked. */
  const atEnd = (w: World) => w.me.out || (!w.me.need && followed.every((job) => (w.me.e[job]!.cannot && w.me.e[job]!.v === at(job, w.t)) || (!w.me.e[job]!.v && !(job === 0 && w.me.mine && at(0, w.t))) || (screen(w.me, job) === state(job, at(job, w.t)) && w.me.e[job]!.on === On.plain)));

  const none = JOBS.map(() => 0);
  /** A line has just opened, and its first picture is on its way. */
  const begin: World = {
    t: 0, r: 1, open: true, line: [{ k: 'picture', job: 0, t: 0, r: 1, out: 0 }], calls: [], send: undefined, calm: false, deaf: false, told: none, toldR: 1, past: 0, hole: -1, seen: none, twist: none, wrong: '',
    left: { reads: size.reads, pictures: size.pictures, breaks: size.breaks, lost: size.lost, slow: size.slow, hints: size.hints, unreadable: size.unreadable, hurt: size.hurt, twisted: size.twisted, ends: size.ends, refusals: size.refusals, ages: size.ages, restarts: size.restarts },
    me: { e: JOBS.map(() => NOBODY), heard: [0, 0, 0], r: 1, need: 2, gap: false, mine: false, out: false },
  };

  /** Every part is below 65536. */
  const key = (w: World) => {
    const { me, left: l } = w;
    const call = (c: Call) => c.job + 8 * (c.t + 1 + 8 * (c.r + 4 * (c.c + 4 * (+c.late + 2 * (+c.old + 2 * (+c.over + 2 * (+c.gone + 2 * +c.dead)))))));
    const entry = (e: Entry) => e.v + 8 * (e.on + 4 * (e.cannot + 4 * (e.shown + 4 * (+e.must + 2 * e.print))));
    const five = (list: number[]) => list.reduce((m, x) => m * 8 + x, 0);
    return String.fromCharCode(
      w.t + 8 * (w.r + 4 * (+w.open + 2 * (+w.calm + 2 * (+w.deaf + 2 * (w.toldR + 4 * (me.need + 4 * (+me.out + 2 * +me.gap))))))), (w.wrong ? (w.wrong === 'e' ? 1 : 2) : 0) + 4 * (w.past + 8 * (w.hole + 1 + 8 * (me.r + 4 * +me.mine))),
      five(w.told), five(w.twist), five(me.heard), ...followed.flatMap((job) => [entry(me.e[job]!), w.seen[job]!]),
      l.reads + 4 * (l.pictures + 4 * (l.breaks + 4 * (l.lost + 4 * (l.slow + 4 * (l.hints + 4 * l.unreadable))))), l.hurt + 4 * (l.twisted + 4 * (l.ends + 4 * (l.refusals + 4 * (l.ages + 4 * l.restarts)))), ...(w.send ? [1, call(w.send)] : [0]), w.calls.length,
      ...w.calls.map(call), ...w.line.map((x) => +(x.k === 'picture') + 2 * (x.job + 8 * (x.t + 8 * (x.r + 4 * x.out)))),
    );
  };
  return { begin, next, broken, atEnd, key };
}

/** Goes every way from the beginning. The same situation is looked at once, and the ways through it are counted. A situation that comes back on its own way is a circle, and that breaks (b). */
export function everyOrder(size: Size, rules: Rules): { orders: bigint; situations: number; reds: Set<Broken>; circle?: string } {
  const { begin, next, broken, atEnd, key } = model(size, rules);
  const seen = new Map<string, bigint | undefined>();
  const reds = new Set<Broken>();
  let circle: string | undefined;
  const go = (w: World): bigint => {
    const id = key(w);
    if (seen.has(id)) {
      const known = seen.get(id);
      if (known === undefined) { circle ??= id; reds.add('b'); }
      return known ?? 0n;
    }
    seen.set(id, undefined);
    const red = broken(w);
    if (red) reds.add(red);
    const ways = next(w);
    if (!ways.length && !atEnd(w)) reds.add('b');
    let orders = ways.length ? 0n : 1n;
    for (const way of ways) orders += go(way.to);
    seen.set(id, orders);
    return orders;
  };
  const orders = go(begin);
  return { orders, situations: seen.size, reds, ...(circle !== undefined && { circle }) };
}

type Model = ReturnType<typeof model>;
/** The shortest order to the first situation that is wrong. */
function way({ key, next }: Model, from: World, wrong: (w: World, id: string) => Broken | undefined): { red: Red; at: World } | undefined {
  const came = new Map<string, { before: string; say: string } | undefined>([[key(from), undefined]]);
  let now: [string, World][] = [[key(from), from]];
  while (now.length) {
    const then: [string, World][] = [];
    for (const [id, w] of now) for (const { say, to } of next(w)) {
      const k = key(to);
      const red = wrong(to, k);
      if (red) {
        const steps = [say];
        for (let at = came.get(id); at; at = came.get(at.before)) steps.unshift(at.say);
        // The step that closes a circle begins at the beginning itself.
        return { red: { broken: red, steps }, at: to };
      }
      if (came.has(k)) continue;
      came.set(k, { before: id, say });
      then.push([k, to]);
    }
    now = then;
  }
}
/** The shortest order that breaks one of the promises. */
export function shortest(size: Size, rules: Rules, which?: Broken): Red | undefined {
  const m = model(size, rules);
  return way(m, m.begin, (w) => {
    const red = m.broken(w) ?? (!m.atEnd(w) && !m.next(w).length ? 'b' : undefined);
    return red && (!which || red === which) ? red : undefined;
  })?.red;
}
/** The order into a circle, and the steps of the circle itself. */
export function circle(size: Size, rules: Rules): { into: string[]; round: string[] } | undefined {
  const id = everyOrder(size, rules).circle;
  if (id === undefined) return undefined;
  const m = model(size, rules);
  const into = way(m, m.begin, (_, k) => (k === id ? 'b' : undefined))!;
  return { into: into.red.steps, round: way(m, into.at, (_, k) => (k === id ? 'b' : undefined))!.red.steps };
}
