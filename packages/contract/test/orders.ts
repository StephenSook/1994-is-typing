// Every order in which the words about one entry can reach a client: docs/plan/CONTRACT.md, "A late word can take Saved away, but it can never give it".
// The world in this file is honest and knows the true time of each word. The client does not. What has to hold is judged by what the world knows, never by what the client believes.

/** What a client does with a word. Each name is one sentence of the contract that can be taken back, to see what it is good for. */
export type Rules = {
  /** What makes an answer on its way late: only a picture (the text before Jan 1), or every word about the entry. */
  late: 'pictures' | 'words';
  /** A frame that nobody could read counts for every entry. */
  unreadableCounts: boolean;
  /** A gap, a line that ended and a new line count for every entry too. */
  missedCounts: boolean;
  /** An undo that is saved and names the entry is a word about it. */
  undoTells: boolean;
  /** A restore that is saved is a word about every entry, because it may have changed it. */
  restoreTells: boolean;
  /** A message or a picture of an older book than that undo or restore is a late word for the same entries. */
  olderBook: 'late' | 'counts';
  /** The client keeps the number of that book when the rights rise. */
  keepsBook: boolean;
  /** What a late answer with a higher version does. `saved`: it takes Saved away. `version`: and the client keeps that version. `word`: and it is a word like every other, so the answers on their way are late. */
  lateTakes: 'nothing' | 'saved' | 'version' | 'word';
  /** A late answer that holds nothing new is a word that counts. */
  emptyCounts: boolean;
  /** A late receipt is compared with the one on the screen before it is thrown away. */
  lateCompares: boolean;
  /** How many read_job for one entry may be on their way. With two, the client starts a second one when the first is late. */
  questions: 1 | 2;
  /** A read_job ends when its time is over. */
  timeLimit: boolean;
  /** An answer that comes after that is a late word. */
  afterLimit: 'late' | 'counts';
  /** A higher rightsVersion counts in a late answer too. */
  lateRights: boolean;
  /** A message of a line whose first picture is older than the rights that the client knows, or did not come yet: it counts, it is ignored, or it is a late word. */
  oldLine: 'counts' | 'ignored' | 'late';
  /** A message that comes while the client waits for a picture is a late word. */
  waits: boolean;
  /** When the client replaces a line: when its picture is older than the rights that it knows or they rose after the line was opened, or also when its first picture did not come yet. */
  replaces: 'outlived' | 'without a picture';
  /** An entry in an end state that a picture leaves out. `unsaid`: it is no longer said. `same book`: it stays when the picture is of the newest book that a word named, without a gap. `no undo`: and no undo or restore came. `steps`: it stays when each step of the book since the last picture was the first saved of an add or an edit. The last one forgets that the rights have to be the same too. */
  leftOut: 'unsaid' | 'same book' | 'no undo' | 'steps' | 'steps, any rights';
};

/**
 * own: a message about the entry. undo: the undo of the entry is saved, and it names the entry. restore: a restore is saved, and it names nothing.
 * moved: a message about a neighbour that a restore changed. added: somebody else's add is saved for the first time.
 * h: the revision of the book. rev: the one in the receipt. left: the state that a picture leaves out, or that an undo has made. c: which of two receipts.
 */
type Word = { k: 'own' | 'picture' | 'undo' | 'restore' | 'moved' | 'added'; v: number; r: number; h: number; rev: number; left: number; c: number };
/** late: what the client believes. old: what the world knows. gone: its answer never comes. over: its time is over, and the client does not wait for it any more. */
type Call = { asked: boolean; late: boolean; old: boolean; gone: boolean; over: boolean; v: number; r: number; c: number };
/** shownV, shownR, shownC: the version, the rights and the content of the receipt whose values are on the screen, 0 without one. r: the highest rights that it knows. lineR: those of the pictures of this line, 0 before the first one. openR: what it knew when it opened the line. h: the newest book that it counts. steps: the exception for a picture still holds. back: the book of the newest undo or restore that it heard of. mine: it has sent the entry. doubt: two receipts under this version. */
type Client = { v: number; sure: boolean; doubt: boolean; shownV: number; shownR: number; shownC: number; r: number; lineR: number; openR: number; need: boolean; gap: boolean; h: number; steps: boolean; back: number; mine: boolean };
type Budget = { reads: number; sends: number; pictures: number; breaks: number; lost: number; slow: number; hints: number; elsewhere: number; unreadable: number; hurt: number; others: number; twisted: number };
type World = {
  v: number; r: number; h: number; open: boolean; line: Word[]; reads: Call[]; send: Call | undefined; me: Client; left: Budget;
  /** Nothing disturbs any more. The client and the answers to it go on. */
  calm: boolean;
  /** The book of each undone that the entry had, the newest one last. */
  undoneIn: number[];
  /** The newest state that an arrived word named, and the highest rights in one. */
  toldV: number; toldR: number;
  /** A word can have been missed, and no picture came since. */
  blind: boolean;
  /** The version of which two receipts came while one stood on the screen. */
  twist: number;
  /** The rights in the pictures of this line. */
  lineR: number;
  /** Saved has just come onto the screen with a word that was late. */
  wrong: boolean;
};
/** knows: the rights that the client knows at the beginning, 0 when it never heard of any. rights: the highest that come. back: what takes the entry back. */
export type Size = Budget & { states: readonly string[]; knows: 0 | 1; rights: number; back: 'undo' | 'restore' };
export type Broken = 'a' | 'b' | 'c' | 'e';
export type Red = { broken: Broken; steps: string[] };

const OPEN = ['waiting', 'typing', 'checking'];

export function screen(me: Client, states: readonly string[]) {
  return me.v === 0 ? 'none' : me.doubt ? 'could not tell' : me.sure ? states[me.v - 1]! : 'checking again';
}

// The client. Each function takes what it knows and a word, and gives what it knows then. `late` says that the calls on their way are late now.
type Heard = { me: Client; late: 'none' | 'reads' | 'all' };
const NO_VALUES = { shownV: 0, shownR: 0, shownC: 0 };

/** A word that is not late. */
function take(me: Client, v: number, r: number, c: number): Client {
  if (v < me.v || (v === me.v && me.doubt)) return me;
  if (v === me.v && me.shownV === v && me.shownR === r && me.shownC !== c) return { ...me, ...NO_VALUES, sure: false, doubt: true };
  return { ...me, v, doubt: false, sure: true, shownV: v, shownR: r, shownC: c };
}
const newRights = (me: Client, r: number, rules: Rules): Client => ({ ...me, ...NO_VALUES, r, sure: false, steps: false, back: rules.keepsBook ? me.back : 0 });

/** A late word can take Saved away, and it never gives it. */
function takes(me: Client, v: number, r: number, c: number, rules: Rules): Heard {
  if (rules.lateCompares && v === me.v && me.shownV === v && me.shownR === r && me.shownC !== c) return { me: { ...me, ...NO_VALUES, sure: false, doubt: true }, late: 'all' };
  if (v <= me.v || rules.lateTakes === 'nothing') return { me, late: 'none' };
  if (rules.lateTakes === 'saved') return { me: { ...me, sure: false }, late: 'none' };
  return { me: { ...me, ...NO_VALUES, sure: false, doubt: false, v }, late: rules.lateTakes === 'word' ? 'all' : 'none' };
}
/** The state and the version can be read, and the receipt cannot. */
const damaged = (me: Client, v: number): Client => (v < me.v ? me : { ...me, ...NO_VALUES, v, sure: false, doubt: me.doubt && v === me.v });

/** The client learns that an undo or a restore is saved, from a message or from an answer about its own number. */
function changes(before: Client, k: 'undo' | 'restore', h: number, late: Heard['late'], rules: Rules, states: readonly string[]): Heard {
  if (!(k === 'undo' ? rules.undoTells : rules.restoreTells)) return { me: before, late };
  const me = { ...before, back: Math.max(before.back, h) };
  const state = states[me.v - 1];
  return { me: state === 'saved' || (k === 'restore' && state === 'undone') ? { ...me, sure: false } : me, late: 'all' };
}

function hearsLine(before: Client, w: Word | 'beat', how: 'good' | 'unreadable' | 'hurt', rules: Rules, states: readonly string[]): Heard {
  const counts = rules.late === 'words' ? 'all' : 'none';
  if (how === 'unreadable') return { me: { ...before, gap: false, steps: false, need: true, sure: false }, late: rules.unreadableCounts ? 'all' : 'none' };
  const strict = rules.leftOut === 'steps' || rules.leftOut === 'steps, any rights';
  if (w !== 'beat' && w.k === 'picture') {
    let me: Client = { ...before, gap: false, lineR: Math.max(before.lineR, w.r) };
    // It is a late word as a whole.
    if (w.r < me.r) return { me: takes({ ...me, need: true, steps: false }, w.v, w.r, w.c, rules).me, late: counts };
    if (w.r > me.r) me = newRights(me, w.r, rules);
    const any = rules.leftOut === 'steps, any rights';
    const stays = rules.leftOut !== 'unsaid' && w.h === me.h && !before.gap && before.steps && (me.steps || any) && me.v > 0 && !OPEN.includes(states[me.v - 1]!);
    const kept = any ? before : me;
    me = { ...me, need: false, h: strict ? w.h : Math.max(me.h, w.h), steps: true };
    if (w.v === 0) me = stays ? { ...me, sure: kept.sure, shownV: kept.shownV, shownR: kept.shownR, shownC: kept.shownC } : { ...me, sure: false };
    else if (rules.olderBook === 'late' && w.h < me.back) me = takes(me, w.v, w.r, w.c, rules).me;
    else me = how === 'hurt' ? damaged(me, w.v) : take(me, w.v, w.r, w.c);
    return { me, late: rules.late === 'words' ? 'all' : 'reads' };
  }
  let me = before;
  let late: Heard['late'] = 'none';
  if (me.gap) {
    me = { ...me, gap: false, steps: false, need: true, sure: false };
    if (rules.missedCounts) late = 'all';
  }
  if (w === 'beat') return { me, late };
  const taken = states[w.v - 1] === 'undone';
  // The book. A first saved is one step when its own receipt has the next number.
  if (strict) {
    if ((w.k === 'added' || w.k === 'own') && how === 'good' && w.rev === w.h && w.h === me.h + 1) me = { ...me, h: w.h };
    else if (w.h !== me.h || w.k !== 'own' || taken) me = { ...me, steps: false };
  } else me = { ...me, h: Math.max(me.h, w.h), steps: me.steps && !(rules.leftOut !== 'same book' && (w.k === 'undo' || w.k === 'restore')) };
  if (w.k === 'undo' || w.k === 'restore') return changes(me, w.k, w.h, late, rules, states);
  if (w.k !== 'own') return { me, late };
  if (me.lineR < me.r && rules.oldLine === 'ignored') return { me, late };
  if ((me.lineR < me.r && rules.oldLine === 'late') || (me.need && rules.waits) || (rules.olderBook === 'late' && w.h < me.back)) me = takes(me, w.v, w.r, w.c, rules).me;
  else me = how === 'hurt' ? damaged(me, w.v) : take(me, w.v, w.r, w.c);
  return { me, late: counts === 'all' ? 'all' : late };
}

function hearsAnswer(before: Client, c: Call, rules: Rules): Heard {
  let me = before;
  const nothing = c.v === 0; // null: it names no rights
  if (!nothing && c.r < me.r) return { me, late: 'none' };
  const more = !nothing && c.r > me.r;
  if (c.late) {
    if (more && rules.lateRights) return { me: takes({ ...newRights(me, c.r, rules), need: true }, c.v, c.r, c.c, rules).me, late: 'all' };
    const heard: Heard = nothing ? { me, late: 'none' } : takes(me, c.v, c.r, c.c, rules);
    return rules.emptyCounts ? { ...heard, late: 'all' } : heard;
  }
  if (more) me = { ...newRights(me, c.r, rules), need: true };
  me = nothing ? { ...me, ...NO_VALUES, v: 0, sure: true, doubt: false } : take(me, c.v, c.r, c.c);
  return { me, late: more || rules.late === 'words' ? 'all' : 'none' };
}

/** The client asks by itself: it does not know how its entry stands, and no question is on its way that could still tell. */
function asks({ me, reads, send }: World, rules: Rules): boolean {
  const waits = reads.filter((c) => !c.over);
  if (me.sure || me.doubt || !(me.v || (me.mine && !send))) return false;
  return rules.questions === 1 ? !waits.length : waits.length < 2 && waits.every((c) => c.late);
}
const outlived = (me: Client) => (me.lineR ? me.lineR < me.r : me.openR < me.r);

// The world around it.
const FRESH: Call = { asked: false, late: false, old: false, gone: false, over: false, v: 0, r: 0, c: 0 };
const spend = (w: World, what: keyof Budget): World => ({ ...w, left: { ...w.left, [what]: w.left[what] - 1 } });
const mark = (w: World, late: Heard['late'], old: boolean): World => late === 'none' && !old ? w : {
  ...w, reads: w.reads.map((c) => (c.gone ? c : { ...c, late: c.late || late !== 'none', old: c.old || old })),
  send: w.send && { ...w.send, late: w.send.late || late === 'all', old: w.send.old || old },
};
/** old: what came makes every call on its way old. fresh: what came may give Saved. */
function after(w: World, { me, late }: Heard, states: readonly string[], old: boolean, fresh: boolean): World {
  const gives = screen(me, states) === 'saved' && (screen(w.me, states) !== 'saved' || me.v !== w.me.v);
  return mark({ ...w, me, wrong: gives && !fresh }, late, old);
}
const told = (w: World, v: number, r: number): World => ({ ...w, toldV: Math.max(w.toldV, v), toldR: Math.max(w.toldR, r) });
const compared = (w: World, v: number, r: number, c: number): World => (w.me.shownV === v && v > 0 && w.me.shownR === r && w.me.shownC !== c ? { ...w, twist: v } : w);

const NAME = { own: 'the entry', picture: 'the picture', undo: 'the undo with its target', restore: 'the restore', moved: 'a neighbour', added: 'the add of somebody else' };
/** The next state of the entry, and every order of the messages of that one transaction. */
function grows(w: World, size: Size): { say: string; to: World }[] {
  const [v, state] = [w.v + 1, size.states[w.v]!];
  const again = state === 'saved' && size.states.slice(0, w.v).includes('saved');
  const h = w.h + +(state === 'saved' || state === 'undone');
  const word = (k: Word['k']): Word => ({ k, v: k === 'own' ? v : 0, r: w.r, h, rev: k === 'own' && state === 'saved' && !again ? h : 0, left: k === 'undo' || k === 'restore' ? v : 0, c: 0 });
  const [own, undo, restore, moved] = [word('own'), word('undo'), word('restore'), word('moved')];
  const sent = state === 'undone' && size.back === 'undo' ? [[own, undo], [undo, own]]
    : state === 'undone' || again ? [[own, restore, moved], [own, moved, restore], [restore, own, moved], [restore, moved, own], [moved, own, restore], [moved, restore, own]] : [[own]];
  return (w.open ? sent : [[]]).map((words) => ({ say: `database: ${state} ${v}${words.length > 1 ? `, and the messages go out as: ${words.map((x) => NAME[x.k]).join(', ')}` : ''}`, to: { ...w, v, h, undoneIn: state === 'undone' ? [...w.undoneIn, h] : w.undoneIn, line: [...w.line, ...words] } }));
}
const without = <T>(list: T[], i: number) => list.filter((_, n) => n !== i);

function picturesOf(w: World, states: readonly string[]): { say: string; word: Word }[] {
  const named = { say: w.v ? 'a picture with the entry' : 'a picture of a shop that does not have it', word: { k: 'picture' as const, v: w.v, r: w.r, h: w.h, rev: 0, left: 0, c: 0 } };
  // A picture has room for every open entry, and it may leave out a settled one.
  if (!w.v || OPEN.includes(states[w.v - 1]!)) return [named];
  return [named, { say: 'a picture that leaves the entry out', word: { ...named.word, v: 0, left: w.v } }];
}

/** Everything that can happen next. */
function next(from: World, size: Size, rules: Rules): { say: string; to: World }[] {
  const w = from.wrong ? { ...from, wrong: false } : from;
  const all: { say: string; to: World }[] = [];
  const can = (say: string, to: World) => { all.push({ say, to }); };
  const { left, me } = w;
  const { states } = size;
  const missed = rules.missedCounts ? 'all' : 'none';
  if (!w.calm) {
    can('nothing disturbs any more', { ...w, calm: true, left: NOTHING });
    if (w.v > 0 && w.v < states.length) all.push(...grows(w, size));
    for (let r = w.r + 1; r <= size.rights; r++) can(`database: the rights rise to ${r}, and the machine closes the line`, { ...w, r, open: false });
    if (left.reads && !asks(w, rules) && w.reads.filter((c) => !c.over).length < rules.questions) can('client: read_job starts', spend({ ...w, reads: [...w.reads, FRESH] }, 'reads'));
    if (left.sends && !w.send) can('client: add_job starts', spend({ ...w, send: FRESH, me: { ...me, mine: true } }, 'sends'));
    if (left.pictures && w.open) for (const p of picturesOf(w, states)) {
      can(`machine: sends ${p.say}`, spend({ ...w, line: [...w.line, p.word] }, 'pictures'));
      // The picture is newer than the last messages of a transaction, so they are not sent any more.
      for (let n = w.line.length - 1; n >= 0 && n >= w.line.length - 2 && w.line[n]!.h === w.h && w.line[n]!.k !== 'picture'; n--) can(`machine: sends ${p.say} in the place of the last ${w.line.length - n}`, spend({ ...w, line: [...w.line.slice(0, n), p.word] }, 'pictures'));
    }
    if (left.others) can('database: an add of somebody else is saved', spend({ ...w, h: w.h + 1, line: w.open ? [...w.line, { k: 'added', v: 0, r: w.r, h: w.h + 1, rev: w.h + 1, left: 0, c: 0 }] : w.line }, 'others'));
    if (left.elsewhere) can('database: a restore changes only a neighbour', spend({ ...w, h: w.h + 1, line: w.open ? [...w.line, { k: 'restore', v: 0, r: w.r, h: w.h + 1, rev: 0, left: w.v, c: 0 }, { k: 'moved', v: 0, r: w.r, h: w.h + 1, rev: 0, left: 0, c: 0 }] : w.line }, 'elsewhere'));
    if (left.breaks && w.open) can('the line breaks', spend(mark({ ...w, open: false, line: [], blind: true, me: { ...me, need: true, gap: false } }, missed, true), 'breaks'));
    if (left.hints) states.flatMap((state, i) => (state === 'undone' && i < w.v ? [i] : [])).forEach((i, n) => {
      can(`arrives: an answer about the ${size.back} itself, and it is saved`, spend(after(told(w, i + 1, 0), changes(me, size.back, w.undoneIn[n]!, 'none', rules, states), states, true, false), 'hints'));
    });
    if (w.send?.asked) can('lost: the answer to add_job', { ...w, send: undefined, me: { ...me, sure: me.sure && me.v > 0 } });
  }
  if (asks(w, rules)) can('client: read_job starts, because it does not know', { ...w, reads: [...w.reads, FRESH] });
  if (w.open && me.need && me.lineR && !me.gap && !w.line.some((x) => x.k === 'picture')) for (const p of picturesOf(w, states)) can(`machine: sends ${p.say}, because the client asked for one`, { ...w, line: [...w.line, p.word] });
  if (w.open && me.gap && !w.line.length) can('arrives: a beat', after({ ...w, blind: true }, hearsLine(me, 'beat', 'good', rules, states), states, true, false));
  if ((!w.open && !w.line.length) || (rules.oldLine !== 'counts' && outlived(me))) for (const p of picturesOf(w, states)) can(`client: opens a new line, with ${p.say}`, mark({ ...w, open: true, line: [p.word], lineR: 0, blind: true, me: { ...me, need: true, gap: false, lineR: 0, openR: me.r } }, missed, true));
  w.reads.forEach((c, i) => {
    // The client cannot see the difference between an answer that never comes and one that comes after the limit.
    const over = { ...c, over: true, late: c.late || rules.afterLimit === 'late', old: true };
    if (c.gone && rules.timeLimit) can(`client: the time of read ${i + 1} is over, and its answer never comes`, { ...w, reads: without(w.reads, i) });
    if (left.slow && rules.timeLimit && !c.gone && !c.over) can(`client: the time of read ${i + 1} is over, and its answer is still on its way`, spend({ ...w, reads: w.reads.map((x, n) => (n === i ? over : x)) }, 'slow'));
    if (c.gone) return;
    if (!c.asked) {
      const gives = (to: World, say: string, more: Partial<Call>) => can(`database: answers read ${i + 1} with ${w.v ? `${states[w.v - 1]} ${w.v}` : 'null'}${say}`, { ...to, reads: to.reads.map((x, n) => (n === i ? { ...c, asked: true, v: w.v, r: w.v ? w.r : 0, ...more } : x)) });
      gives(w, '', {});
      if (left.twisted && w.v) gives(spend(w, 'twisted'), ' and another receipt', { c: 1 });
      return;
    }
    const rest = { ...w, reads: without(w.reads, i) };
    // A word that is not late makes the other calls old, and so does a late one that holds something new.
    const old = c.v > w.toldV || c.r > w.toldR || !c.old;
    can(`arrives: the answer to read ${i + 1}${c.late ? ' (late)' : ''}${c.over ? ', after its time' : ''}: ${c.v ? `${states[c.v - 1]} ${c.v}` : 'null'}${c.c ? ' with another receipt' : ''}`, after(compared(told(rest, c.v, c.r), c.v, c.r, c.c), hearsAnswer(me, c, rules), states, old, !c.old));
    if (left.lost) can(`lost: the answer to read ${i + 1}`, spend(c.over ? rest : { ...w, reads: w.reads.map((x, n) => (n === i ? { ...FRESH, gone: true } : x)) }, 'lost'));
  });
  if (w.send && !w.send.asked) {
    for (const { to } of w.v ? [{ to: w }] : grows(w, size)) can(`database: takes add_job and answers ${states[to.v - 1]} ${to.v}`, { ...to, send: { ...w.send, asked: true, v: to.v, r: to.r } });
  } else if (w.send) {
    const c = w.send;
    can(`arrives: the answer to add_job${c.late ? ' (late)' : ''}: ${states[c.v - 1]} ${c.v}`, after(compared(told({ ...w, send: undefined }, c.v, c.r), c.v, c.r, c.c), hearsAnswer(me, c, rules), states, c.v > w.toldV || c.r > w.toldR || !c.old, !c.old));
  }
  const first = w.line[0];
  if (first) {
    const rest = { ...w, line: w.line.slice(1) };
    const what = first.k === 'picture' ? (first.v ? `a picture with ${states[first.v - 1]} ${first.v}` : 'a picture without the entry') : first.k === 'own' ? `the message ${states[first.v - 1]} ${first.v}` : `the message of ${NAME[first.k]}`;
    const names = first.k === 'own' || first.k === 'picture';
    const lineR = first.k === 'picture' ? Math.max(w.lineR, first.r) : w.lineR;
    const current = lineR >= Math.max(w.toldR, me.r);
    const blind = first.k === 'picture' ? !current : w.blind || me.gap;
    const seen = { ...told(rest, first.v || first.left, names ? first.r : 0), lineR, blind };
    const old = names || first.k === 'undo' || first.k === 'restore' || me.gap;
    can(`arrives: ${what}`, after(names ? compared(seen, first.v, first.r, first.c) : seen, hearsLine(me, first, 'good', rules, states), states, old, current && !blind));
    if (left.lost) can(`lost: ${what}`, spend({ ...rest, me: { ...me, gap: true } }, 'lost'));
    if (left.unreadable) can(`arrives and nobody can read it: ${what}`, spend(after({ ...told(rest, first.v || first.left, 0), blind: true }, hearsLine(me, first, 'unreadable', rules, states), states, true, false), 'unreadable'));
    if (left.hurt && first.v) can(`arrives, and its receipt cannot be read: ${what}`, spend(after(seen, hearsLine(me, first, 'hurt', rules, states), states, true, false), 'hurt'));
  }
  return all;
}

function broken(w: World, size: Size): Broken | undefined {
  if (screen(w.me, size.states) === 'saved' && (!w.toldV || size.states[w.toldV - 1] !== 'saved' || w.twist === w.me.v)) return 'a';
  if (w.wrong) return 'e';
  if (w.me.shownV && (w.me.shownR < w.toldR || w.me.shownV !== w.me.v)) return 'c';
}
/** When nothing can happen any more, the screen has to show the truth. */
const atEnd = (w: World, size: Size) => w.me.doubt || screen(w.me, size.states) === (w.v ? size.states[w.v - 1] : 'none');

const NOTHING: Budget = { reads: 0, sends: 0, pictures: 0, breaks: 0, lost: 0, slow: 0, hints: 0, elsewhere: 0, unreadable: 0, hurt: 0, others: 0, twisted: 0 };
/** A line has just opened, and its first picture is on its way. Nobody has sent the entry yet. */
const begin = ({ states: _, knows, rights: _r, back: _b, ...left }: Size): World => ({
  v: 0, r: 1, h: 0, open: true, line: [{ k: 'picture', v: 0, r: 1, h: 0, rev: 0, left: 0, c: 0 }], reads: [], send: undefined, left, calm: false, undoneIn: [], toldV: 0, toldR: 0, blind: true, twist: 0, lineR: 0, wrong: false,
  me: { v: 0, sure: false, doubt: false, ...NO_VALUES, r: knows, lineR: 0, openR: knows, need: true, gap: false, h: 0, steps: false, back: 0, mine: false },
});

const KINDS = ['own', 'picture', 'undo', 'restore', 'moved', 'added'];
/** One small number for each part, so that two equal situations have one key. */
const key = (w: World) => {
  const { me, left: l } = w;
  const call = (c: Call | undefined) => (c ? 1 + (+c.asked + 2 * (+c.late + 2 * (+c.old + 2 * (+c.gone + 2 * (+c.over + 2 * (c.c + 2 * (c.r + 4 * c.v))))))) : 0);
  const reads = w.reads.map(call);
  return String.fromCharCode(
    w.v + 8 * (w.r + 4 * (+w.open + 2 * (+w.calm + 2 * (+w.blind + 2 * (+w.wrong + 2 * w.twist))))), w.toldV + 8 * (w.toldR + 4 * (w.lineR + 4 * (w.h + 16 * me.openR))),
    me.v + 8 * (me.shownV + 8 * (me.shownR + 4 * (me.shownC + 2 * (me.r + 4 * me.lineR)))), me.h + 16 * (+me.sure + 2 * (+me.doubt + 2 * (+me.need + 2 * (+me.gap + 2 * (+me.steps + 2 * +me.mine))))),
    l.reads + 4 * (l.sends + 4 * (l.pictures + 4 * (l.breaks + 4 * l.lost))), l.unreadable + 4 * (l.hurt + 4 * (l.others + 4 * (l.twisted + 4 * (l.slow + 4 * (l.hints + 4 * l.elsewhere))))), call(w.send), me.back + 16 * ((w.undoneIn[0] ?? 0) + 16 * (w.undoneIn[1] ?? 0)), reads[0] ?? 0, reads[1] ?? 0, reads[2] ?? 0, reads[3] ?? 0,
    ...w.line.map((x) => 1 + (x.v + 8 * (x.r + 4 * (KINDS.indexOf(x.k) + 8 * (x.h + 8 * (x.left + 8 * +(x.rev > 0))))))),
  );
};

/** Goes every way from the beginning. The same situation is looked at once, and the ways through it are counted. A situation that comes back on its own way is a circle, and that breaks (b). */
export function everyOrder(size: Size, rules: Rules): { orders: bigint; situations: number; reds: Set<Broken>; circle?: string } {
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
    const red = broken(w, size);
    if (red) reds.add(red);
    const ways = next(w, size, rules);
    if (!ways.length && !atEnd(w, size)) reds.add('b');
    let orders = ways.length ? 0n : 1n;
    for (const way of ways) orders += go(way.to);
    seen.set(id, orders);
    return orders;
  };
  const orders = go(begin(size));
  return { orders, situations: seen.size, reds, ...(circle !== undefined && { circle }) };
}

/** The shortest order to the first situation that is wrong. */
function way(from: World, size: Size, rules: Rules, wrong: (w: World, id: string) => Broken | undefined): { red: Red; at: World } | undefined {
  const came = new Map<string, { before: string; say: string } | undefined>([[key(from), undefined]]);
  let now: [string, World][] = [[key(from), from]];
  while (now.length) {
    const then: [string, World][] = [];
    for (const [id, w] of now) for (const { say, to } of next(w, size, rules)) {
      const k = key(to);
      const red = wrong(to, k);
      if (red) {
        const steps = [say];
        for (let at = came.get(id); at; at = came.get(at.before)) steps.unshift(at.say);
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
export const shortest = (size: Size, rules: Rules, which?: Broken): Red | undefined => way(begin(size), size, rules, (w) => {
  const red = broken(w, size) ?? (w.calm && !atEnd(w, size) && !next(w, size, rules).length ? 'b' : undefined);
  return red && (!which || red === which) ? red : undefined;
})?.red;
/** The order into a circle, and the steps of the circle itself. */
export function circle(size: Size, rules: Rules): { into: string[]; round: string[] } | undefined {
  const id = everyOrder(size, rules).circle;
  if (id === undefined) return undefined;
  const into = way(begin(size), size, rules, (_, k) => (k === id ? 'b' : undefined))!;
  return { into: into.red.steps, round: way(into.at, size, rules, (_, k) => (k === id ? 'b' : undefined))!.red.steps };
}

/** How many lines the client opens when the rights rise and nothing gets lost: one for each rise that it learns. Gives the shortest order with more, or the number of situations that it looked at. */
export function tooManyLines(rules: Rules, rises: number): { steps: string[] } | { situations: number } {
  type Step = { me: Client; r: number; line: Word[]; learned: number; more: number; answers: number; messages: number; steps: string[] };
  const word = (k: Word['k'], r: number): Word => ({ k, v: 1, r, h: 0, rev: 0, left: 0, c: 0 });
  const replaced = (s: Step, before: number): Step => {
    for (let at = { ...s, learned: s.learned + +(s.me.r > before) }; ; at = { ...at, me: { ...at.me, lineR: 0, need: true, openR: at.me.r }, line: [word('picture', at.r)], more: at.more + 1, steps: [...at.steps, 'client: opens a new line'] }) {
      if (!(rules.replaces === 'outlived' ? outlived(at.me) : at.me.lineR < at.me.r) || at.more > at.learned) return at;
    }
  };
  const first: Step = { me: begin({ ...NOTHING, states: [], knows: 1, rights: 1, back: 'undo' }).me, r: 1, line: [word('picture', 1)], learned: 0, more: 0, answers: 3, messages: 2, steps: [] };
  const seen = new Set<string>();
  let now = [replaced(first, 1)];
  while (now.length) {
    const then: Step[] = [];
    for (const s of now) {
      if (s.more > s.learned) return { steps: s.steps };
      const { steps, ...rest } = s;
      const id = JSON.stringify(rest);
      if (seen.has(id)) continue;
      seen.add(id);
      const go = (say: string, to: Partial<Step>) => { then.push(replaced({ ...s, ...to, steps: [...steps, say] }, s.me.r)); };
      for (let r = s.r + 1; r <= rises + 1; r++) go(`database: the rights rise to ${r}`, { r });
      if (s.messages) go('machine: sends a message', { line: [...s.line, word('own', s.r)], messages: s.messages - 1 });
      if (s.answers) for (const late of [false, true]) go(`arrives: an answer${late ? ' (late)' : ''} with rights ${s.r}`, { me: hearsAnswer(s.me, { ...FRESH, asked: true, late, v: 1, r: s.r }, rules).me, answers: s.answers - 1 });
      const [one, ...line] = s.line;
      if (one) go(`arrives: ${one.k === 'picture' ? 'the picture of the line' : 'a message'}, with rights ${one.r}`, { me: hearsLine(s.me, one, 'good', rules, ['waiting']).me, line });
    }
    now = then;
  }
  return { situations: seen.size };
}
