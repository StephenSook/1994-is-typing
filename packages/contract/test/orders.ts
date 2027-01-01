// Every order in which the words about one entry can reach a client: docs/plan/CONTRACT.md, "Reading the live line".
// The database here is honest, and this file knows the true time of each word. The client does not.

/** What a client does with a word. Each name is one sentence of the contract that can be taken away, to see what it is good for. */
export type Rules = {
  /** What makes an answer on its way late: only a picture (the text before Jan 1), or every word about the entry. */
  late: 'pictures' | 'words';
  /** A frame that nobody could read counts for every entry. */
  unreadableCounts: boolean;
  /** What a late answer with a higher version does. `saved`: it takes Saved away. `version`: and the client keeps that version. `word`: and it is a word like every other, so the answers on their way are late. */
  lateTakes: 'nothing' | 'saved' | 'version' | 'word';
  /** A higher rightsVersion counts in a late answer too. */
  lateRights: boolean;
  /** A message of a line whose first picture is older than the rights that the client knows, or did not come yet: it counts, it is ignored, or it is a late word. */
  oldLine: 'counts' | 'ignored' | 'late';
  /** When the client replaces a line: when its picture is older than the rights that it knows or they rose after the line was opened, or also when its first picture did not come yet. */
  replaces: 'outlived' | 'without a picture';
  /** An entry in an end state that a picture leaves out: it is no longer said. Or it stays when the picture is of the same book as the newest word, heard without a gap since the last picture. Or that, and no undo or restore was among those words. The last one forgets that the rights have to be the same too. */
  leftOut: 'unsaid' | 'same book' | 'same book, no undo' | 'same book, no undo, any rights';
  /** An answer of the database, also a late one, moves the newest book that the client heard of. The contract has no headRev in an answer, so this only shows that the rule holds also for a client that takes one from elsewhere. */
  answersTell: boolean;
  /** Between a loss and the new picture the client says nothing good, whatever it hears. The text leaves that open, so both have to hold. */
  waits: boolean;
};

/** h: the revision of the book. `other`: somebody else's add was saved. `undo`: an undo or a restore was saved, and it does not say what it changed. left: the state that a picture leaves out. */
type Word = { k: 'job' | 'picture' | 'nothing' | 'other' | 'undo'; v: number; r: number; h: number; left?: number };
type Call = { asked: boolean; late: boolean; v: number; r: number; h: number };
/** seenR: the rights under which the shown receipt was made. r: the highest rights that it knows. lineR: those of the pictures of this line, 0 before the first one. h: the newest book that it heard of. gapless and undo: what it heard since the last picture had no gap, and had a saved undo or restore in it. */
type Client = { v: number; sure: boolean; seenR: number; r: number; lineR: number; need: boolean; gap: boolean; h: number; gapless: boolean; undo: boolean };
type World = {
  v: number; r: number; h: number; open: boolean; line: Word[]; reads: Call[]; send: Call | undefined; me: Client;
  /** The newest word that arrived, by the time of the database, and the highest rights in one. A message about another entry says neither. */
  toldV: number; toldR: number;
  left: { reads: number; sends: number; pictures: number; lines: number; lost: number; unreadable: number; hurt: number; others: number };
};
/** knows: the rights that the client knows at the beginning. 0: it never heard of any. */
export type Size = World['left'] & { states: readonly string[]; knows: 0 | 1 };
export type Red = { broken: 'a' | 'b' | 'c'; steps: string[] };

const OPEN = ['waiting', 'typing', 'checking'];

export function screen(me: Client, states: readonly string[]) {
  return me.v === 0 ? 'none' : me.sure ? states[me.v - 1]! : 'checking again';
}

// The client. Each function takes what it knows and a word, and gives what it knows then. `late` says that the calls on their way are late now.
type Heard = { me: Client; late: 'none' | 'reads' | 'all' };

const take = (me: Client, v: number, r: number, rules: Rules): Client =>
  v < me.v ? me : { ...me, v, sure: !(rules.waits && me.need), seenR: r };
const newRights = (me: Client, r: number): Client => ({ ...me, r, sure: false, seenR: 0 });

/** A late word can take Saved away, and it never gives it. */
function takes(me: Client, v: number, rules: Rules): Heard {
  if (v <= me.v || rules.lateTakes === 'nothing') return { me, late: 'none' };
  return { me: { ...me, sure: false, v: rules.lateTakes === 'saved' ? me.v : v }, late: rules.lateTakes === 'word' ? 'all' : 'none' };
}

function hearsLine(before: Client, w: Word, how: 'good' | 'unreadable' | 'hurt', rules: Rules, states: readonly string[]): Heard {
  const counts = rules.late === 'words' ? 'all' : 'none';
  if (how === 'unreadable') return { me: { ...before, gap: false, gapless: false, need: true, sure: false }, late: rules.unreadableCounts ? 'all' : 'none' };
  if (w.k === 'picture') {
    let me: Client = { ...before, gap: false, lineR: Math.max(before.lineR, w.r) };
    // It is a late word as a whole.
    if (w.r < me.r) return takes({ ...me, need: true }, how === 'hurt' ? 0 : w.v, rules);
    if (w.r > me.r) me = newRights(me, w.r);
    const stays = rules.leftOut !== 'unsaid' && w.h === me.h && me.gapless && !before.gap && !(rules.leftOut !== 'same book' && me.undo) && !OPEN.includes(states[me.v - 1]!);
    me = { ...me, need: false, h: Math.max(me.h, w.h), gapless: true, undo: false };
    if (how === 'hurt') me = { ...me, sure: false };
    else if (w.v === 0 && rules.leftOut === 'same book, no undo, any rights') me = { ...me, sure: before.sure && stays, seenR: before.seenR };
    else me = w.v === 0 ? { ...me, sure: me.sure && stays } : take(me, w.v, w.r, rules);
    return { me, late: rules.late === 'words' ? 'all' : 'reads' };
  }
  const me = { ...before, ...(before.gap && { gap: false, gapless: false, need: true, sure: false }), h: Math.max(before.h, w.h), undo: before.undo || w.k === 'undo' };
  if (w.k !== 'job') return { me, late: 'none' };
  if (how === 'hurt') return { me: { ...me, sure: false }, late: counts };
  if (me.lineR < me.r && rules.oldLine !== 'counts') return rules.oldLine === 'late' ? takes(me, w.v, rules) : { me, late: 'none' };
  return { me: take(me, w.v, w.r, rules), late: counts };
}

function hearsAnswer(before: Client, c: Call, rules: Rules): Heard {
  let me = rules.answersTell ? { ...before, h: Math.max(before.h, c.h) } : before;
  const nothing = c.v === 0; // null: it names no rights
  if (!nothing && c.r < me.r) return { me, late: 'none' };
  const more = !nothing && c.r > me.r;
  if (c.late) {
    if (!more || !rules.lateRights) return nothing ? { me, late: 'none' } : takes(me, c.v, rules);
    return { me: takes({ ...newRights(me, c.r), need: true }, c.v, rules).me, late: 'all' };
  }
  if (more) me = { ...newRights(me, c.r), need: true };
  me = nothing ? { ...me, v: 0, sure: false, seenR: 0 } : take(me, c.v, c.r, rules);
  return { me, late: more || rules.late === 'words' ? 'all' : 'none' };
}

// The world around it.
const allLate = (w: World, late: Heard['late']): World => late === 'none' ? w : {
  ...w, reads: w.reads.map((c) => ({ ...c, late: true })), send: w.send && late === 'all' ? { ...w.send, late: true } : w.send,
};
const after = (w: World, { me, late }: Heard): World => allLate({ ...w, me }, late);
const told = (w: World, v: number, r: number): World => ({ ...w, toldV: Math.max(w.toldV, v), toldR: Math.max(w.toldR, r) });
const spend = (w: World, what: keyof World['left']): World => ({ ...w, left: { ...w.left, [what]: w.left[what] - 1 } });
/** An end state is a new book. An undo and a restore are saved themselves, and that message comes first. */
function grows(w: World, states: readonly string[]): World {
  const [v, state] = [w.v + 1, states[w.v]!];
  const h = w.h + +(state === 'saved' || state === 'undone');
  const first: Word[] = state === 'undone' || states[w.v - 1] === 'undone' ? [{ k: 'undo', v: 0, r: w.r, h }] : [];
  return { ...w, v, h, line: w.open ? [...w.line, ...first, { k: 'job', v, r: w.r, h }] : w.line };
}
const without = <T>(list: T[], i: number) => list.filter((_, n) => n !== i);

function picturesOf(w: World, states: readonly string[]): { say: string; word: Word }[] {
  const named = { say: w.v ? 'a picture with the entry' : 'a picture of a shop that does not have it', word: { k: 'picture' as const, v: w.v, r: w.r, h: w.h } };
  // A picture has room for every open entry, and it may leave out a settled one.
  if (!w.v || OPEN.includes(states[w.v - 1]!)) return [named];
  return [named, { say: 'a picture that leaves the entry out', word: { k: 'picture', v: 0, r: w.r, h: w.h, left: w.v } }];
}

/** Everything that can happen next. */
function next(w: World, size: Size, rules: Rules): { say: string; to: World }[] {
  const all: { say: string; to: World }[] = [];
  const can = (say: string, to: World) => { all.push({ say, to }); };
  const { left, me } = w;
  if (w.v > 0 && w.v < size.states.length) can(`database: ${size.states[w.v]} ${w.v + 1}`, grows(w, size.states));
  if (w.r === 1) can('database: the rights rise, and the machine closes the line', { ...w, r: 2, open: false });
  if (left.reads && w.reads.length < 2) can('client: read_job starts', spend({ ...w, reads: [...w.reads, { asked: false, late: false, v: 0, r: 0, h: 0 }] }, 'reads'));
  if (left.sends && !w.send) can('client: add_job starts', spend({ ...w, send: { asked: false, late: false, v: 0, r: 0, h: 0 } }, 'sends'));
  if (left.pictures && w.open) for (const p of picturesOf(w, size.states)) can(`machine: sends ${p.say}`, spend({ ...w, line: [...w.line, { ...p.word }], left }, 'pictures'));
  // The picture can come between the message of the undo and the one of the entry. It is newer than the second one, so that one is not sent any more.
  if (left.pictures && w.open && w.line.at(-2)?.k === 'undo' && w.line.at(-1)?.k === 'job') for (const p of picturesOf(w, size.states)) can(`machine: sends ${p.say} right after the message of the undo`, spend({ ...w, line: [...w.line.slice(0, -1), p.word] }, 'pictures'));
  if (left.others) can('database: an add of somebody else is saved', spend({ ...w, h: w.h + 1, line: w.open ? [...w.line, { k: 'other', v: 0, r: w.r, h: w.h + 1 }] : w.line }, 'others'));
  if (left.lines) for (const p of picturesOf(w, size.states)) can(`client: opens a new line, with ${p.say}`, spend({ ...w, open: true, line: [p.word], me: { ...me, need: true, gap: false, lineR: 0 } }, 'lines'));
  w.reads.forEach((c, i) => {
    if (!c.asked) return can(`database: answers read ${i + 1} with ${w.v ? `${size.states[w.v - 1]} ${w.v}` : 'null'}`, { ...w, reads: w.reads.map((x, n) => (n === i ? { ...c, asked: true, v: w.v, r: w.r, h: w.h } : x)) });
    const rest = { ...w, reads: without(w.reads, i) };
    can(`arrives: the answer to read ${i + 1}${c.late ? ' (late)' : ''}: ${c.v ? `${size.states[c.v - 1]} ${c.v}` : 'null'}`, after(told(rest, c.v, c.r), hearsAnswer(me, c, rules)));
  });
  if (w.send && !w.send.asked) {
    const there = w.v ? w : grows(w, size.states);
    can(`database: takes add_job and answers ${size.states[there.v - 1]} ${there.v}`, { ...there, send: { ...w.send, asked: true, v: there.v, r: there.r, h: there.h } });
  } else if (w.send) {
    can(`arrives: the answer to add_job${w.send.late ? ' (late)' : ''}: ${size.states[w.send.v - 1]} ${w.send.v}`, after(told({ ...w, send: undefined }, w.send.v, w.send.r), hearsAnswer(me, w.send, rules)));
    can('lost: the answer to add_job', { ...w, send: undefined });
  }
  const first = w.line[0];
  if (first) {
    const rest = { ...w, line: w.line.slice(1) };
    const what = first.k === 'other' ? 'the message of another entry' : first.k === 'undo' ? 'the message of the undo or the restore' : first.k === 'picture' ? (first.v ? `a picture with ${size.states[first.v - 1]} ${first.v}` : 'a picture without the entry') : `the message ${size.states[first.v - 1]} ${first.v}`;
    const arrived = first.k === 'undo' || first.k === 'other' ? rest : told(rest, first.left ?? first.v, first.r);
    can(`arrives: ${what}`, after(arrived, hearsLine(me, first, 'good', rules, size.states)));
    if (left.lost) can(`lost: ${what}`, spend({ ...rest, me: { ...me, gap: true } }, 'lost'));
    if (left.unreadable) can(`arrives and nobody can read it: ${what}`, spend(after(arrived, hearsLine(me, first, 'unreadable', rules, size.states)), 'unreadable'));
    if (left.hurt && first.v) can(`arrives, and only the entry cannot be read: ${what}`, spend(after(arrived, hearsLine(me, first, 'hurt', rules, size.states)), 'hurt'));
  }
  return all;
}

/** Nothing disturbs any more: the line beats, a picture comes if the client needs one, and one read is answered if it still does not know. */
function rests(w: World, size: Size, rules: Rules): boolean {
  let me = w.me;
  if (w.open) me = hearsLine(me, { k: 'nothing', v: 0, r: w.r, h: 0 }, 'good', rules, size.states).me;
  const ends = (one: Client) => {
    let now = one;
    if (!now.sure) now = hearsAnswer(now, { asked: true, late: false, v: w.v, r: w.r, h: w.h }, rules).me;
    return !now.need && screen(now, size.states) === (w.v ? size.states[w.v - 1] : 'none');
  };
  if (w.open && !me.need) return ends(me);
  return picturesOf(w, size.states).every((p) => ends(hearsLine({ ...me, gap: false, lineR: 0 }, p.word, 'good', rules, size.states).me));
}

function broken(w: World, size: Size, rules: Rules): Red['broken'] | undefined {
  const saved = screen(w.me, size.states) === 'saved';
  if (saved && (!w.toldV || size.states[w.toldV - 1] !== 'saved')) return 'a';
  if (saved && w.me.seenR < w.toldR) return 'c';
  if (!w.line.length && !w.reads.length && !w.send && !rests(w, size, rules)) return 'b';
}

/** A line has just opened, and its first picture is on its way. Nobody has sent the entry yet. */
const begin = ({ states: _, knows, ...left }: Size): World => ({
  v: 0, r: 1, h: 0, open: true, line: [{ k: 'picture', v: 0, r: 1, h: 0 }], reads: [], send: undefined, toldV: 0, toldR: 0, left,
  me: { v: 0, sure: false, seenR: 0, r: knows, lineR: 0, need: true, gap: false, h: 0, gapless: false, undo: false },
});

/** One small number for each part, so that two equal situations have one key. */
const key = (w: World) => {
  const call = (c: Call | undefined) => (c ? 1 + (+c.asked + 2 * +c.late + 4 * (c.r + 3 * (c.v + 8 * c.h))) : 0);
  const { me, left: l } = w;
  const reads = w.reads.map(call);
  return String.fromCharCode(
    w.v + 8 * (w.r + 4 * +w.open) + 128 * w.toldV + 1024 * w.toldR,
    me.v + 8 * (me.r + 4 * (+me.sure + 2 * (+me.need + 2 * (+me.gap + 2 * (me.seenR + 4 * (me.lineR + 4 * (+me.gapless + 2 * +me.undo))))))),
    l.reads + 4 * (l.sends + 4 * (l.pictures + 4 * (l.lines + 4 * l.lost))), l.unreadable + 4 * (l.hurt + 4 * (l.others + 4 * (w.h + 8 * me.h))), call(w.send), reads[0] ?? 0, reads[1] ?? 0,
    ...w.line.map((x) => 1 + (x.v + 8 * (x.r + 4 * (['job', 'picture', 'nothing', 'other', 'undo'].indexOf(x.k) + 8 * (x.h + 8 * (x.left ?? 0)))))),
  );
};

/** Goes every way from the beginning. The same situation is looked at once, and the ways through it are counted. */
export function everyOrder(size: Size, rules: Rules): { orders: bigint; situations: number; reds: Set<Red['broken']> } {
  const seen = new Map<string, bigint>();
  const reds = new Set<Red['broken']>();
  const go = (w: World): bigint => {
    const id = key(w);
    const known = seen.get(id);
    if (known !== undefined) return known;
    const red = broken(w, size, rules);
    if (red) reds.add(red);
    const ways = next(w, size, rules);
    let orders = ways.length ? 0n : 1n;
    for (const way of ways) orders += go(way.to);
    seen.set(id, orders);
    return orders;
  };
  const orders = go(begin(size));
  return { orders, situations: seen.size, reds };
}

/** The shortest order that breaks one of the promises. */
export function shortest(size: Size, rules: Rules, which?: Red['broken']): Red | undefined {
  const from = new Map<string, { before: string; say: string } | undefined>();
  let now: [string, World][] = [[key(begin(size)), begin(size)]];
  from.set(now[0]![0], undefined);
  while (now.length) {
    const then: [string, World][] = [];
    for (const [id, w] of now) {
      const red = broken(w, size, rules);
      if (red && (!which || red === which)) {
        const steps: string[] = [];
        for (let at = from.get(id); at; at = from.get(at.before)) steps.unshift(at.say);
        return { broken: red, steps };
      }
      for (const { say, to } of next(w, size, rules)) {
        const k = key(to);
        if (from.has(k)) continue;
        from.set(k, { before: id, say });
        then.push([k, to]);
      }
    }
    now = then;
  }
}

/** How many lines the client opens when the rights rise and nothing gets lost: one for each rise that it learns. Gives the shortest order with more, or the number of situations that it looked at. */
export function tooManyLines(rules: Rules, rises: number): { steps: string[] } | { situations: number } {
  type Step = { me: Client; knew: number; r: number; line: Word[]; more: number; answers: number; messages: number; steps: string[] };
  const replaced = (s: Step): Step => {
    for (let at = s; ; at = { ...at, me: { ...at.me, lineR: 0, need: true }, knew: at.me.r, line: [{ k: 'picture', v: 1, r: at.r, h: 0 }], more: at.more + 1, steps: [...at.steps, 'client: opens a new line'] }) {
      const outlived = at.me.lineR ? at.me.lineR < at.me.r : at.knew < at.me.r;
      if (!(rules.replaces === 'outlived' ? outlived : at.me.lineR < at.me.r) || at.more > at.me.r - 1) return at;
    }
  };
  const first: Step = { me: { v: 0, sure: false, seenR: 0, r: 1, lineR: 0, need: true, gap: false, h: 0, gapless: false, undo: false }, knew: 1, r: 1, line: [{ k: 'picture', v: 1, r: 1, h: 0 }], more: 0, answers: 3, messages: 2, steps: [] };
  const seen = new Set<string>();
  let now = [replaced(first)];
  while (now.length) {
    const then: Step[] = [];
    for (const s of now) {
      if (s.more > s.me.r - 1) return { steps: s.steps };
      const { steps, ...rest } = s;
      const id = JSON.stringify(rest);
      if (seen.has(id)) continue;
      seen.add(id);
      const go = (say: string, to: Partial<Step>) => { then.push(replaced({ ...s, ...to, steps: [...steps, say] })); };
      if (s.r <= rises) go('database: the rights rise', { r: s.r + 1 });
      if (s.messages) go('machine: sends a message', { line: [...s.line, { k: 'job', v: 1, r: s.r, h: 0 }], messages: s.messages - 1 });
      if (s.answers) for (const late of [false, true]) go(`arrives: an answer${late ? ' (late)' : ''} with rights ${s.r}`, { me: hearsAnswer(s.me, { asked: true, late, v: 1, r: s.r, h: 0 }, rules).me, answers: s.answers - 1 });
      const [word, ...line] = s.line;
      if (word) go(`arrives: ${word.k === 'picture' ? 'the picture of the line' : 'a message'}, with rights ${word.r}`, { me: hearsLine(s.me, word, 'good', rules, ['waiting']).me, line });
    }
    now = then;
  }
  return { situations: seen.size };
}
