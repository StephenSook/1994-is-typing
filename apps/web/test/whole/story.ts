// One random story: a person, a browser with faults, and a shop. After every step the rules are checked against the shop.
import { act } from 'react';
import type { JobInSnapshot, Vals } from '@1994/contract';
import type { Mine } from '../../src/session';
import type { Said } from '../../src/words/use';
import { sccv } from '../../src/app/programs/sccv';
import { statusOf } from '../../src/app/usePhone';
import { browser, type Tab } from './browser';
import { chance } from './chance';
import { broken, GONE, type Meant, type Wish } from './rules';

const STEPS = {
  // What a person does.
  entry: 14, change: 8, write: 3, save: 5, another: 3, show: 6, answer: 34, find: 4, again: 3, old: 5,
  // What the shop does, and how it reaches the page.
  look: 5, retype: 6, delete: 4,
  live: 20, machine: 5, hear: 6, others: 3, late: 7, time: 6,
  // What goes wrong.
  slow: 4, gap: 4, reload: 3, close: 1, tab: 2, crash: 4, full: 1, room: 3, offline: 2, online: 4, cut: 2, join: 1, over: 1, moved: 2,
};

export async function story(seed: number, words: Said, steps = 32) {
  const by = chance(seed);
  const lasting = !by.luck(4);
  const b = browser(by, words, { lasting });
  const { world } = b;
  const wishes = new Map<string, Wish>();
  const meant: Meant = { taken: new Set(), thrown: new Set() };
  const log: string[] = [];
  let tags = 0;
  /** The words that stand in the form of a page now, as the person knows them. */
  const forms = new WeakMap<Tab, Wish>();
  const does = async (run: () => unknown) => { await act(async () => { await run(); }); };

  /** The numbers that a tap gave to a wish, as far as this browser wrote them down. */
  function numbers() {
    for (const m of b.written()) for (const wish of wishes.values()) if (Object.values(m.send).some((v) => v.startsWith(`${wish.tag} `))) wish.ids.add(m.id);
  }
  const { quiet } = b;
  const hereOf = (tab: Tab) => tab.now.get().shopId ?? tab.session.joined() ?? 'first';

  /** The person says yes to another shop. A change of a record takes all the words of that record along. */
  const takeAlong = (tab: Tab, values: Vals, to: string) => { for (const wish of wishes.values()) if (wish === forms.get(tab) || Object.values(values).some((v) => v.startsWith(`${wish.tag} `))) wish.for.add(to); };

  async function write(tab: Tab) {
    if (tab.phone.entry) return;
    const { draft } = tab.phone;
    const old = forms.get(tab);
    if (draft.row || (old && Object.values(draft.values).some(Boolean))) {
      if (!draft.row) return;
      const tag = `RUA ${++tags}`;
      const wish = { tag, for: new Set([opened.get(tab)!]), ids: new Set<string>(), twice: 0 };
      wishes.set(tag, wish); forms.set(tab, wish);
      return does(() => tab.phone.change('address', `${tag} N. ${by.below(99)}-B`));
    }
    const tag = `ANN ${++tags}`;
    const wish = { tag, for: new Set([hereOf(tab)]), ids: new Set<string>(), twice: 0 };
    wishes.set(tag, wish); forms.set(tab, wish);
    for (const [key, text] of [['name', `${tag} ${by.of(['D\'AVILA', 'B-52', 'J. R.', 'SILVA'])}`], ['postcode', '13010-000'], ['state', 'SP']] as const) await does(() => tab.phone.change(key, text));
  }

  /** The numbers of these words that went out and may be in some shop. A new number beside one of them needs a yes, also in the next shop. */
  const mayBeIn = (wish: Wish) => [...wish.ids].filter((id) => {
    const job = [...b.shops.values()].map((s) => s.jobs.get(id)).find(Boolean);
    return b.out.get(id) === 'went' && !(job && GONE.has(job.state));
  });

  async function save(tab: Tab) {
    if (tab.phone.entry) return;
    if (tab.phone.elsewhere) {
      if (by.luck(50)) { takeAlong(tab, tab.phone.draft.values, hereOf(tab)); await does(() => tab.phone.moveHere()); }
    }
    const wish = forms.get(tab);
    const before = tab.phone;
    const old = wish ? mayBeIn(wish) : [];
    const yes = wish?.twice;
    await does(() => tab.phone.save());
    // The page asks whether there may be two. Not everybody says yes.
    if (!tab.dead && tab.phone.doubt && by.luck(60)) {
      const { draft: { row, values } } = tab.phone;
      const all = [...wishes.values()].filter((w) => w === wish || (!row && Object.values(values).some((v) => v.startsWith(`${w.tag} `))));
      for (const w of all) w.twice++;
      await does(() => tab.phone.saveTwice());
      // It was not taken, so the yes is used up. A page that died in the middle of it can have sent it all the same.
      if (!tab.dead && !tab.phone.entry) for (const w of all) w.twice--;
    }
    if (tab.dead) return;
    if (tab.phone.entry && old.length && yes === wish!.twice) throw Error(`C: "${wish!.tag}" got a new number, and nobody asked about ${old.join(', ')}`);
    const { entry, trouble, elsewhere, draft, ask } = tab.phone as Tab['phone'];
    if (entry && wish) { wish.ids.add(entry.id); forms.delete(tab); if (!b.written().some((m) => m.id === entry.id) && !b.out.has(entry.id)) throw Error(`D: taken and not kept: ${entry.id}`); }
    // Not taken: the words are still there and the page says why.
    else if (wish && (!trouble && !elsewhere && ask.n === before.ask.n)) throw Error('D: not taken, and nothing is said');
    else if (wish && JSON.stringify(draft.values) !== JSON.stringify(before.draft.values)) throw Error('D: not taken, and the form is not as it was');
  }

  /** The person does what the page offers under the answer. */
  async function answer(tab: Tab) {
    const { entry, status, phone } = { ...tab.phone, phone: tab.phone };
    if (!entry || !status) return;
    // A change that became a new entry has the old words of its record too. What the person wrote is the newest of them.
    const wish = [...wishes.values()].findLast((w) => w.ids.has(entry.id));
    const { key } = status;
    if (phone.twice && (key === 'unsure' || key === 'set_aside')) {
      if (by.luck(30)) return does(() => phone.note('there'));
      for (const w of wishes.values()) if (w === wish || Object.values(entry.send).some((v) => v.startsWith(`${w.tag} `))) w.twice++;
      return does(() => phone.sendTwice());
    }
    if (key === 'unsure' && !entry.noted) return does(() => phone.note(by.luck(70) ? 'missing' : 'there'));
    if ((key === 'unsure' && entry.noted === 'missing') || (key === 'set_aside' && entry.noted !== 'there')) return does(() => phone.tryAgain());
    if (key === 'unknown' && !phone.ended) return does(() => phone.askAgain());
    if (key === 'refused' || (key === 'dropped' && !phone.ended)) {
      if (!wish) forms.delete(tab);
      if (wish) { forms.set(tab, wish); if (entry.kind === 'add') wish.for.add(hereOf(tab)); }
      // A change goes on in the shop of its record, and so does everything that is written into it from here on.
      if (entry.row) opened.set(tab, entry.shopId!);
      return does(() => phone.changeIt());
    }
    if ((key === 'dropped' || key === 'unknown') && phone.ended) {
      meant.taken.add(entry.id);
      // It goes into the shop that is here, or into the next one that this visitor gets.
      if (wish) forms.set(tab, wish); else forms.delete(tab);
      takeAlong(tab, { ...entry.was, ...entry.values }, tab.now.get().link === 'ended' ? 'first' : hereOf(tab));
      return does(() => phone.intoNewShop());
    }
    if (key === 'conflict') return does(() => phone.keepMine());
    if (key === 'saved' && entry.kind === 'add' && by.luck(50)) {
      let preview: Awaited<ReturnType<typeof phone.previewUndo>>;
      await does(async () => { void phone.previewUndo(entry.id).then((p) => { preview = p; }); });
      await quiet();
      if (preview && !tab.dead) await does(() => { void tab.phone.undo(preview!); });
      return undefined;
    }
    // The rest is a wait. Most people look at it a little longer.
    if (key === 'saved' || by.luck(15)) return does(() => phone.another());
    return undefined;
  }

  /** The shop of the record in the form. */
  const opened = new WeakMap<Tab, string>();
  const found = new WeakMap<Tab, { shopId: string; rows: Parameters<Tab['phone']['open']>[0][] }>();
  async function find(tab: Tab) {
    const had = found.get(tab);
    if (had?.rows.length && !tab.phone.entry && !Object.values(tab.phone.draft.values).some(Boolean)) {
      found.delete(tab);
      if (had.shopId === tab.now.get().shopId) opened.set(tab, had.shopId);
      await does(() => tab.phone.open(by.of(had.rows), had.shopId));
      if (tab.phone.draft.row && opened.get(tab) !== had.shopId) throw Error('E: a record of another shop was opened');
      return undefined;
    }
    return does(() => { void tab.phone.find('ann').then((rows) => { if (rows) found.set(tab, rows); }); });
  }

  /** In the middle of an entry the person looks at an old one, reads it, and goes back. */
  async function look(tab: Tab) {
    if (tab.phone.entry) await does(() => tab.phone.another());
    if (!tab.dead && by.luck(70)) await write(tab);
    const all = tab.now.get().mine;
    if (tab.dead || !all.length) return;
    const before = JSON.stringify(tab.phone.draft);
    if (forms.get(tab)) seen.add('looked in the middle of an entry');
    await does(() => tab.phone.show(by.of(all).id));
    await quiet();
    if (!tab.dead) await does(() => tab.phone.another());
    if (!tab.dead && JSON.stringify(tab.phone.draft) !== before) throw Error('D: the person only looked, and the form is not as it was');
  }
  /** The person empties every box, and writes the same words once more, or goes on to somebody else. */
  async function retype(tab: Tab) {
    const wish = forms.get(tab);
    if (tab.phone.entry || !wish) return;
    const had = tab.phone.draft.values;
    // The words are written now, so they are for the shop of now.
    const again = by.luck(75);
    for (const key of Object.keys(had)) await does(() => tab.phone.change(key, ''));
    if (!again) { if (!tab.phone.draft.row) forms.delete(tab); else for (const [key, value] of Object.entries(had)) await does(() => tab.phone.change(key, value)); return; }
    if (!tab.phone.draft.row) takeAlong(tab, had, hereOf(tab));
    if (wish.ids.size) seen.add('typed old words again');
    for (const [key, value] of Object.entries(had)) await does(() => tab.phone.change(key, value));
    if (by.luck(60) && !tab.dead) await save(tab);
  }
  /** Somebody else sits here next, so an entry that no shop has goes away on purpose. */
  async function throwAway(tab: Tab) {
    const now = tab.now.get();
    const all = now.mine.filter(({ id }) => ['dropped', 'unknown'].includes(statusOf(now, id, words, sccv).key));
    if (!all.length) return;
    const { id } = by.of(all);
    await does(() => tab.phone.show(id));
    const { throwAway: tap } = tab.phone;
    if (tab.dead || !tap) return;
    meant.thrown.add(id);
    await does(tap);
    await quiet();
    if (tab.dead || tab.phone.trouble) return;
    if ([...b.written(), ...b.waits()].some((m) => m.id === id) || (await b.lines()).some((row) => row.includes(id))) throw Error(`D: thrown away, and still kept: ${id} ${JSON.stringify([b.written().map((m) => m.id), b.waits().map((m) => m.id), await b.lines()])}`);
    seen.add('thrown away');
  }

  const savedOf = (tab: Tab) => tab.now.get().mine.filter((m) => m.kind === 'add' && m.shopId === tab.now.get().shopId && shopOf(tab)?.jobs.get(m.id)?.state === 'saved');
  /** An entry goes out and its answer is lost. The page comes back, asks, and hears Saved before the first word of the machine. Meanwhile somebody takes the entry back. */
  async function slow(tab: Tab) {
    if (tab.phone.entry) await does(() => tab.phone.another());
    if (!tab.dead) await write(tab);
    world.loseAnswers = true;
    if (!tab.dead) await save(tab);
    await quiet();
    world.loseAnswers = false;
    if (tab.dead) return;
    for (let n = 0; n < 6; n++) shopOf(tab)?.work(false);
    b.die(tab); open();
    const back = b.live().at(-1)!;
    await quiet();
    if (back.dead) return;
    const mine = savedOf(back);
    if (!mine.length) return;
    const { id } = mine.find((m) => m.tried && !m.taken) ?? by.of(mine);
    await does(() => back.phone.show(id));
    await quiet();
    const shop = shopOf(back);
    if (back.dead || !shop || !back.socket?.open) return;
    if (!back.now.get().page && back.now.get().answers.get(id)?.state === 'saved') seen.add('an answer before the first picture');
    shop.takenBack(id);
    back.socket.pipe.splice(0, Infinity, shop.picture());
    await does(() => b.hear(back));
  }
  /** One word of the machine is lost, the next one says that an entry was taken back, and then comes a picture from before that. */
  async function gap(tab: Tab) {
    await does(() => b.hear(tab));
    const [wire, shop, now] = [tab.socket, shopOf(tab), tab.now.get()];
    const mine = savedOf(tab).filter((m) => now.page?.jobs.get(m.id)?.state === 'saved');
    if (!wire?.open || !shop || !mine.length || now.page?.needSnapshot) return;
    const { id } = by.of(mine);
    wire.pipe.length = 0;
    const before = shop.picture();
    shop.takenBack(id, true);
    const last = wire.pipe.at(-1);
    if (!last?.about.includes(id)) return;
    wire.seq += wire.pipe.length - 1;
    wire.pipe.splice(0, Infinity, last);
    await does(() => b.hear(tab, 1));
    wire.pipe.splice(0, Infinity, before);
    wire.behind = true;
    seen.add('an old picture after a gap');
    await does(() => { tab.phone.show(id); b.hear(tab); });
  }

  const open = () => { b.open(); };
  /** What happened in this story, so the test can say that the stories go where they should. */
  const seen = new Set<string>();
  const shopOf = (tab: Tab) => b.shops.get(tab.now.get().shopId ?? '');

  async function step(what: keyof typeof STEPS | 'begin') {
    const tabs = b.live();
    if (!tabs.length) return open();
    const tab = by.of(tabs);
    const shop = shopOf(tab);
    switch (what) {
      case 'begin': return undefined;
      // A whole entry, and a whole change of a record that was found.
      case 'entry': if (tab.phone.entry) await does(() => tab.phone.another()); await write(tab); return tab.dead ? undefined : save(tab);
      case 'change': {
        if (tab.phone.entry) await does(() => tab.phone.another());
        if (!forms.get(tab)) await find(tab);
        await quiet();
        if (!tab.dead && found.get(tab)) await find(tab);
        // Somebody else can be faster with the same record.
        if (by.luck(30)) shop?.elsewhere();
        if (!tab.dead && tab.phone.draft.row) await write(tab);
        return tab.dead ? undefined : save(tab);
      }
      case 'live': for (let n = 0; n < 3; n++) { for (let k = by.below(4); k; k--) shop?.work(true); await does(() => b.hear(tab)); await quiet(); } return undefined;
      case 'write': return write(tab);
      case 'save': return save(tab);
      case 'another': if (tab.phone.entry) await does(() => tab.phone.another()); return undefined;
      case 'show': { const all = tab.now.get().mine; if (all.length) { const { id } = by.of(all); await does(() => tab.phone.show(id)); } return undefined; }
      case 'look': return look(tab);
      case 'retype': return retype(tab);
      case 'delete': return throwAway(tab);
      case 'answer': return answer(tab);
      // The words of an entry that did not go in are taken up again, also when that was done before.
      case 'old': {
        const now = tab.now.get();
        const all = now.mine.filter(({ id, kind }) => (kind === 'add' || kind === 'edit') && ['refused', 'dropped', 'unknown'].includes(statusOf(now, id, words, sccv).key));
        if (!all.length) return undefined;
        await does(() => tab.phone.show(by.of(all).id));
        if (!tab.dead) await answer(tab);
        if (!tab.dead && by.luck(20)) await retype(tab);
        return tab.dead ? undefined : save(tab);
      }
      case 'find': return find(tab);
      case 'machine': for (let n = 1 + by.below(6); n; n--) shop?.work(true); return undefined;
      case 'hear': return does(() => b.hear(tab, 1 + by.below(6)));
      case 'time': return does(() => { time(1000 * (1 + by.below(70))); });
      case 'late': return does(() => { if (b.late.length) b.late.splice(by.below(b.late.length), 1)[0]!.run(); });
      case 'reload': b.die(tab); return open();
      case 'slow': return slow(tab);
      case 'gap': return gap(tab);
      case 'close': b.die(tab); return undefined;
      case 'tab': if (tabs.length < 2) open(); return undefined;
      case 'crash': world.dying = 1 + by.below(8); return undefined;
      case 'full': world.full = true; return undefined;
      case 'room': world.full = false; return undefined;
      case 'offline': return online(false);
      case 'online': return online(true);
      case 'cut': return does(() => b.drop(tab));
      case 'others': shop?.elsewhere(); return undefined;
      case 'join': {
        const next = b.newShop();
        next.others = true;
        const from = tab.session.shop()?.shopId;
        const did = tab.session.join(next.ticket);
        if (!did && tab.session.shop()?.shopId !== from && !tab.dead) throw Error('E: the invitation failed, and the browser is in another shop');
        if (!did || tab.dead) return undefined;
        b.die(tab); open();
        // The other tabs hear of it, sometimes later than the person taps there.
        if (by.luck(60)) await does(() => { window.dispatchEvent(new StorageEvent('storage', { key: '1994:shop' })); });
        return undefined;
      }
      case 'over': if (shop) { shop.over = true; await does(() => b.drop(tab)); } return undefined;
      // The shop ends under what the person is doing, often a search, and they take the next one.
      case 'moved':
        if (by.luck(70)) { if (tab.phone.entry) await does(() => tab.phone.another()); if (!tab.dead && !found.get(tab)) await find(tab); await quiet(); }
        if (tab.dead) return undefined;
        if (shop) shop.over = true;
        await does(() => b.drop(tab));
        for (let n = 0; n < 3; n++) { await quiet(); await does(() => { time(9000); }); }
        await quiet();
        if (!tab.dead && tab.now.get().link === 'ended') await does(() => tab.phone.again());
        await quiet();
        return tab.dead || !found.get(tab) ? undefined : find(tab);
      case 'again': if (tab.now.get().link === 'ended') await does(() => tab.phone.again()); return undefined;
    }
  }
  async function online(on: boolean) {
    world.offline = !on;
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: on });
    await does(() => { window.dispatchEvent(new Event(on ? 'online' : 'offline')); });
  }
  let time: (ms: number) => void = () => undefined;

  /** For one story at a time: what every page and the shop know after a step. */
  function trace(what: string) {
    const short = (id: string | undefined) => id?.slice(0, 4);
    const page = (tab: Tab) => {
      const now = tab.now.get();
      return `  ${now.link} shop ${short(now.shopId)} waits ${now.waiting} form ${short(tab.phone.entry?.id) ?? JSON.stringify(tab.phone.draft.values.name ?? '')} ${tab.phone.trouble ?? ''} | ${now.mine.map((m) => `${short(m.id)}@${short(m.shopId)}${m.tried ? ' tried' : ''}${m.taken ? ' taken' : ''}${m.refused ? ' refused' : ''}=${statusOf(now, m.id, words, sccv).key}`).join(', ')}`;
    };
    process.stdout.write([`${what} ${world.offline ? 'offline ' : ''}${world.full ? 'full ' : ''}in ${short(b.live()[0]?.session.shop()?.shopId)}`, ...b.live().map(page), ...[...b.shops.values()].map((s) => `  = ${short(s.id)}${s.over ? ' over' : ''}${s.others ? ' others' : ''}: ${[...s.jobs.values()].map((j) => `${short(j.id)} ${j.kind} ${j.state}${j.stateVersion}`).join(', ')}`), `  kept ${b.written().map((m) => short(m.id)).join(',')} taken ${[...meant.taken].map(short).join(',')} thrown ${[...meant.thrown].map(short).join(',')} went ${[...b.out].map(([id, how]) => `${short(id)} ${how}`).join(', ')}`].join('\n') + '\n');
  }

  async function check(what: string) {
    await quiet();
    numbers();
    for (const what of b.happened) seen.add(what);
    for (const tab of b.live()) { if (tab.phone.status) seen.add(`status ${tab.phone.status.key}`); if (tab.phone.twice) seen.add('asked about two'); if (tab.phone.doubt) seen.add('asked about old words'); if (tab.phone.elsewhere) seen.add('asked about another shop'); if (tab.phone.trouble) seen.add(tab.phone.trouble); }
    for (const shop of b.shops.values()) for (const j of shop.jobs.values()) { seen.add(`job ${j.kind} ${j.state}`); if (j.kind === 'edit' && j.of) seen.add('kept mine'); if (j.state === 'saved' && !shop.holds(j.id, shop.moment)) seen.add('wrong receipt'); }
    if ([...wishes.values()].some((w) => w.twice)) seen.add('sent twice after the question');
    if (!b.live().length) seen.add('all pages died');
    if (b.late.length) seen.add('a late answer');
    if (b.live().length > 1) seen.add('two tabs');
    const all = broken(b, wishes, meant, words);
    // What a person typed stands in the form until it is taken, whatever they looked at in between.
    for (const tab of b.live()) { const wish = forms.get(tab); if (wish && !Object.values(tab.phone.draft.values).some((v) => v.startsWith(`${wish.tag} `))) all.push(`D: "${wish.tag}" stood in the form, and is not there any more`); }
    if (process.env.WHOLE_TRACE) trace(what);
    if (all.length) throw Error(all.join('\n'));
    if (!lasting && b.out.size) throw Error('D: a browser that keeps nothing sent something');
  }

  const clock = (run: (ms: number) => void) => { time = run; };
  async function run() {
    try {
      open();
      await check('begin');
      for (let n = 0; n < steps; n++) {
        const what = by.pick(STEPS);
        log.push(what);
        await step(what);
        await check(what);
      }
      await end();
    } catch (error) {
      throw Object.assign(Error(`seed ${seed}, after ${log.join(' ')}\n${error instanceof Error ? error.message : String(error)}`), { cause: error });
    } finally {
      for (const tab of b.live()) b.die(tab);
      for (const { run: answered } of b.late.splice(0)) answered();
      await quiet();
      await online(true);
    }
  }

  /** Everything works again. Now each entry of the shop that is here has to arrive, once, and each word on the page has to be the last truth. */
  async function end() {
    Object.assign(world, { full: false, faults: false, dying: 0 });
    await online(true);
    // Often one page stays open. It has to bring in what the closed ones left, without a reload.
    const stays = by.luck(50) ? by.of(b.live().length ? b.live() : [undefined]) : undefined;
    for (const tab of b.live()) if (tab !== stays) b.die(tab);
    for (const { run: answered } of b.late.splice(0)) answered();
    log.push(stays ? 'end, one page stays' : 'end');
    if (stays) seen.add('one page stays'); else open();
    if (stays?.socket?.behind) stays.socket.pipe.push(stays.socket.shop.picture());
    const [tab] = b.live() as [Tab];
    for (let n = 0; n < 12; n++) {
      await quiet();
      if (tab.now.get().link === 'ended') await does(() => tab.phone.again());
      const shop = shopOf(tab);
      for (let k = 0; k < 12; k++) shop?.work(false);
      await does(() => b.hear(tab));
      await does(() => { time(20000); });
      // A machine that says nothing for so long is asked for everything again.
      await quiet();
      await does(() => b.hear(tab));
      await check('end');
    }
    const shop = shopOf(tab);
    if (!shop) throw Error('end: no shop');
    const mine = tab.now.get().mine.filter((m: Mine) => m.shopId === shop.id && (m.kind === 'add' || m.kind === 'edit'));
    // A picture with the receipt of another entry in it is not read, so the page goes on asking, for every entry of the shop.
    const unread = (shop.picture().event.jobs as JobInSnapshot[]).some((j) => j.receipt && j.receipt.jobId !== j.id) ? ['refreshing', 'unknown'] : [];
    for (const { id, refused } of mine) {
      await does(() => tab.phone.show(id));
      await check('end');
      const key = tab.phone.status?.key;
      const job = shop.jobs.get(id);
      if (!job) { if (!refused) throw Error(`end: ${id} never came to the shop, and the page says ${key}`); continue; }
      const right = job.state === 'saved' ? (shop.holds(id, shop.moment) ? 'saved' : ['unsure', 'refreshing', 'unknown'])
        // An answer with the receipt of another entry is thrown away whole, also when it says undone.
        : job.state === 'undone' && job.receipt?.jobId !== id ? ['undone', 'refreshing', 'unknown'] : job.state;
      if (![right, unread].flat().includes(key as never)) throw Error(`end: the shop says ${job.state}, and the page says ${key}: ${id}`);
    }
    if (tab.now.get().waiting) throw Error(`end: ${tab.now.get().waiting} still waiting`);
    // Nothing of a customer is kept that the list does not show.
    const listed = b.written().map((m) => m.id);
    for (const row of await b.lines()) if (!listed.some((id) => row.includes(id))) throw Error(`end: kept in a line, and in no list: ${row}`);
  }
  return { run, clock, seen };
}
