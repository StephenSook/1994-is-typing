// One random story: a person, a browser with faults, and a shop. After every step the rules are checked against the shop.
import { act } from 'react';
import { JobInSnapshot, type Vals } from '@1994/contract';
import type { Found } from '../../src/app/afterEntry';
import type { Mine } from '../../src/session';
import type { Said } from '../../src/words/use';
import { sccv } from '../../src/app/programs/sccv';
import { statusOf } from '../../src/app/usePhone';
import { browser, type Tab } from './browser';
import { chance } from './chance';
import { practising } from '../../src/app/now';
import { broken, GONE, type Meant, type Wish } from './rules';

const STEPS = {
  // What a person does.
  use: 4, entry: 14, change: 8, write: 3, save: 5, another: 3, show: 6, answer: 34, find: 4, again: 3, old: 5,
  // What the shop does, and how it reaches the page.
  look: 5, retype: 6, delete: 4,
  live: 20, machine: 5, hear: 6, others: 3, late: 7, time: 6, remade: 3,
  // What goes wrong.
  slow: 4, gap: 4, forget: 5, practice: 3, speak: 4, yesterday: 2, undoAgain: 3, fullStart: 1, rights: 3, reload: 3, close: 1, tab: 2, crash: 4, full: 1, room: 3, offline: 2, online: 4, cut: 2, join: 1, over: 1, moved: 2,
};

export async function story(seed: number, words: Said, other: Said, steps = 32) {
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
  const hereOf = (tab: Tab) => practising(tab.now.get()) ? 'practice' : tab.now.get().shopId ?? tab.session.joined() ?? 'first';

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
    const wish: Wish = { tag, for: new Set([hereOf(tab)]), ids: new Set<string>(), twice: 0 };
    wishes.set(tag, wish); forms.set(tab, wish);
    await birthday(tab, wish);
    for (const [key, text] of [['name', `${tag} ${by.of(['D\'AVILA', 'B-52', 'J. R.', 'SILVA'])}`], ['postcode', '13010-000'], ['state', 'SP']] as const) await does(() => tab.phone.change(key, text));
  }

  /** Somebody writes a day, sometimes with another language in the middle of it. */
  async function birthday(tab: Tab, wish: Wish) {
    if (!by.luck(40) || tab.dead) return;
    const [d, m] = [1 + by.below(12), 1 + by.below(12)].map((n) => String(n).padStart(2, '0')) as [string, string];
    wish.day = `${d}/${m}/90`;
    await does(() => tab.phone.change('birthday', tab.phone.reader.order === 'mdy' ? `${m}/${d}/` : `${d}/${m}/`));
    if (by.luck(30)) await does(() => speak(tab));
    await does(() => tab.phone.change('birthday', `${tab.phone.draft.values.birthday}1990`));
  }
  /** What each page speaks now. */
  const french = new WeakSet<Tab>();
  function speak(tab: Tab) { if (french.delete(tab)) return tab.speak(words); french.add(tab); seen.add('another language'); return tab.speak(other); }
  /** The name of the record that the person opened to change it. */
  const person = new WeakMap<Tab, string>();

  /** The numbers of these words that went out and may be in some shop. A new number beside one of them needs a yes, also in the next shop. */
  const mayBeIn = (wish: Wish) => [...wish.ids].filter((id) => {
    const job = [...b.shops.values()].map((s) => s.jobs.get(id)).find(Boolean);
    return b.out.get(id) === 'went' && !(job && GONE.has(job.state));
  });

  async function save(tab: Tab) {
    if (tab.phone.entry) return;
    // Under that number there is another record now, as far as the page can tell.
    if (tab.phone.draft.row && tab.phone.draft.newer && by.luck(60)) {
      seen.add('opened again');
      const had = person.get(tab);
      await does(() => tab.phone.openAgain());
      await quiet();
      if (tab.dead) return;
      const name = tab.phone.draft.row?.values.name;
      if (name !== undefined && !tab.phone.draft.newer) { person.set(tab, name); if (name !== had) forms.delete(tab); }
    }
    if (tab.phone.elsewhere) {
      if (by.luck(50)) { takeAlong(tab, tab.phone.draft.values, hereOf(tab)); await does(() => tab.phone.moveHere()); }
    }
    // The record of an old change can come later than the person looked for it. They read whose it is before they tap Save.
    if (person.get(tab) === '') person.set(tab, tab.phone.draft.row?.values.name ?? '');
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
    // The practice copy has a book of its own, so there cannot be two in it.
    if (tab.phone.entry && old.length && !practising(tab.now.get()) && yes === wish!.twice) throw Error(`C: "${wish!.tag}" got a new number, and nobody asked about ${old.join(', ')}`);
    const { entry, trouble, elsewhere, draft, ask } = tab.phone as Tab['phone'];
    const whose = entry?.row && shopOf(tab)?.names.get(`${entry.row.key} ${entry.row.rowVersion}`);
    if (whose !== undefined && (whose !== before.draft.row?.values.name || whose !== person.get(tab))) throw Error(`J: the person opened ${person.get(tab)}, the form showed ${before.draft.row?.values.name}, and the change is for ${whose}`);
    if (entry && practising(tab.now.get())) { forms.delete(tab); seen.add('saved in the practice copy'); return; }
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
      await does(() => phone.changeIt());
      return entry.row ? readAgain(tab, entry) : undefined;
    }
    if ((key === 'dropped' || key === 'unknown') && phone.ended) {
      meant.taken.add(entry.id);
      // It goes into the shop that is here, or into the next one that this visitor gets.
      if (wish) forms.set(tab, wish); else forms.delete(tab);
      takeAlong(tab, entry.values, tab.now.get().link === 'ended' ? 'first' : hereOf(tab));
      return does(() => phone.intoNewShop());
    }
    if (key === 'conflict') {
      if (entry.kind !== 'edit') return does(() => phone.another());
      // Both values stand there then, and the person saves once more.
      if (wish) forms.set(tab, wish); else forms.delete(tab);
      await does(() => phone.changeIt());
      await readAgain(tab, entry);
      if (!tab.dead && tab.phone.draft.clash) seen.add('both values');
      return undefined;
    }
    if (key === 'saved' && entry.kind === 'add' && by.luck(50)) {
      let preview: Awaited<ReturnType<typeof phone.previewUndo>>;
      await does(async () => { void phone.previewUndo(entry.id).then((p) => { preview = p; }); });
      await quiet();
      // The page asks again by itself. Not everybody waits for it.
      for (let n = by.below(4); n && !preview && !tab.dead; n--) { await does(() => { time(2000); }); await quiet(); }
      if (preview && !tab.dead) { seen.add('an undo after a wait'); yes.set(tab.now.get().shopId!, preview); await does(() => { void tab.phone.undo(preview!); }); }
      return undefined;
    }
    // The rest is a wait. Most people look at it a little longer.
    if (key === 'saved' || by.luck(15)) return does(() => phone.another());
    return undefined;
  }

  /** The record of an old change is read again, and the person looks whose it is. */
  async function readAgain(tab: Tab, entry: Mine) {
    opened.set(tab, entry.shopId!);
    await quiet();
    if (!tab.dead) person.set(tab, tab.phone.draft.row?.values.name ?? '');
  }

  /** The last preview in each shop that somebody said yes to. */
  const yes = new Map<string, Parameters<Tab['phone']['undo']>[0]>();
  /** The shop of the record in the form. */
  const opened = new WeakMap<Tab, string>();
  const found = new WeakMap<Tab, Found>();
  async function find(tab: Tab) {
    const had = found.get(tab);
    if (had?.rows.length && !tab.phone.entry && !Object.values(tab.phone.draft.values).some(Boolean)) {
      found.delete(tab);
      const counts = had.shopId === tab.now.get().shopId && had.gone === tab.now.get().gone;
      if (counts) opened.set(tab, had.shopId);
      const row = by.of(had.rows);
      if (counts) person.set(tab, row.values.name!);
      await does(() => tab.phone.open(row, had));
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
    const [before, { gone }] = [tab.phone.draft, tab.now.get()];
    if (forms.get(tab)) seen.add('looked in the middle of an entry');
    await does(() => tab.phone.show(by.of(all).id));
    await quiet();
    if (!tab.dead) await does(() => tab.phone.another());
    if (tab.dead) return;
    const { draft } = tab.phone;
    // The question about that entry can bring other rights. Then the values of the shop go (rule 14), and each word of the person is still there.
    const stays = tab.now.get().gone === gone ? JSON.stringify(draft) === JSON.stringify(before) : Object.entries(before.values).every(([key, value]) => value === (before.row?.values[key] ?? '') || draft.values[key] === value);
    if (!stays) throw Error('D: the person only looked, and the form is not as it was');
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
    if (!back.now.get().page?.eventNo && back.now.get().page?.jobs.get(id)?.state === 'saved') seen.add('an answer before the first picture');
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
    // A quiet tab has one button. Everything else happens in the one that works.
    if (!tab.now.get().working) return by.luck(50) ? does(() => tab.one.take()) : undefined;
    const shop = shopOf(tab);
    // While the copy in this browser runs, the person writes there, saves, or leaves it.
    if (practising(tab.now.get()) && !['reload', 'close', 'tab', 'crash', 'full', 'room', 'offline', 'online', 'speak', 'late', 'machine', 'others', 'yesterday'].includes(what)) {
      if (tab.phone.entry) await does(() => tab.phone.another());
      if (by.luck(70)) await write(tab);
      if (!tab.dead && by.luck(40)) await save(tab);
      if (!tab.dead && by.luck(50)) await leavePractice(tab);
      return undefined;
    }
    switch (what) {
      case 'begin': case 'use': return undefined;
      // A whole entry, and a whole change of a record that was found.
      case 'entry': if (tab.phone.entry) await does(() => tab.phone.another()); await write(tab); return tab.dead ? undefined : save(tab);
      case 'change': {
        if (tab.phone.entry) await does(() => tab.phone.another());
        if (!forms.get(tab)) await find(tab);
        await quiet();
        if (!tab.dead && found.get(tab)) await find(tab);
        // Somebody else can be faster with the same record.
        if (by.luck(30)) shop?.elsewhere(); else if (by.luck(45)) { await remade(tab); await does(() => b.hear(tab)); await quiet(); }
        if (by.luck(40)) { await does(() => b.hear(tab)); await quiet(); }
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
      case 'late': {
        if (!b.late.length) return undefined;
        const [one] = b.late.splice(by.below(b.late.length), 1);
        // Half of the questions about an entry get their answer only after the page gave them up.
        if (one!.name === 'read_job' && ++slowReads % 2) { await does(() => { time(30000); }); await quiet(); }
        return does(() => one!.run());
      }
      case 'reload': b.die(tab); return open();
      case 'slow': return slow(tab);
      case 'gap': return gap(tab);
      case 'close': b.die(tab); return undefined;
      case 'tab': if (tabs.length < 2) open(); return undefined;
      case 'crash': world.dying = 1 + by.below(8); return undefined;
      case 'full': world.full = world.wasFull = true; return undefined;
      case 'room': world.full = false; return undefined;
      case 'offline': return online(false);
      case 'online': return online(true);
      case 'cut': return does(() => b.drop(tab));
      case 'others': shop?.elsewhere(); return undefined;
      case 'remade': return remade(tab);
      // Somebody changes what this person may see. The machine ends the line, and the page comes back with the other right.
      case 'rights': {
        const now = by.luck(50);
        await does(() => b.rights(now));
        if (!now) return undefined;
        await does(() => { time(4000); }); await quiet();
        if (!tab.dead) await does(() => b.hear(tab));
        return undefined;
      }
      case 'speak': return does(() => speak(tab));
      case 'practice': return does(() => tab.practice(by.luck(75)));
      case 'fullStart': world.full = world.wasFull = true; b.die(tab); return open();
      // Somebody saves in a tab that has been open since yesterday.
      case 'yesterday': {
        const tag = `ANN ${++tags}`;
        const id = by.uuid();
        const send = { name: `${tag} SILVA`, postcode: '13010000', state: 'SP' };
        if (b.yesterday({ id, kind: 'add', formId: 'customer', formVersion: 1, values: send, send })) { wishes.set(tag, { tag, for: new Set(['first']), ids: new Set([id]), twice: 0 }); seen.add('an old tab wrote'); b.die(tab); open(); }
        return undefined;
      }
      // The shop does not find an entry that it has, and the person goes on with what the page offers.
      case 'forget': {
        const mine = savedOf(tab);
        if (!mine.length) return undefined;
        const { id } = by.of(mine);
        world.forgets = true;
        await does(() => { void tab.line.read(id).catch(() => undefined); });
        await quiet();
        world.forgets = by.luck(30);
        if (!tab.dead) await does(() => tab.phone.show(id));
        for (let n = 0; n < 4 && !tab.dead && tab.phone.entry?.id === id; n++) { await quiet(); await answer(tab); if (by.luck(30)) await does(() => b.hear(tab)); await check('forget'); }
        world.forgets = false;
        return undefined;
      }
      // The answer to a yes got lost, the page is loaded anew, and the person says yes to the same preview again.
      case 'undoAgain': {
        const preview = yes.get(tab.now.get().shopId ?? '');
        if (!preview || !shop) return undefined;
        b.die(tab); open();
        const back = b.live().at(-1)!;
        await quiet(); await does(() => b.hear(back)); await quiet();
        if (back.dead || back.now.get().shopId !== shop.id) return undefined;
        seen.add('the same yes after a reload');
        return does(() => { void back.phone.undo(preview); });
      }
      case 'join': {
        const next = b.newShop();
        next.others = true;
        const from = tab.session.shop()?.shopId;
        const did = tab.session.join(next.ticket);
        if (!did && tab.session.shop()?.shopId !== from && !tab.dead) throw Error('E: the invitation failed, and the browser is in another shop');
        if (!did || tab.dead) return undefined;
        b.die(tab); open();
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
  async function remade(tab: Tab) {
    const key = tab.phone.draft.row?.key ?? by.of([...shopOf(tab)?.rows.keys() ?? ['']]);
    if (key) { shopOf(tab)?.remade(key); seen.add('a number that is somebody else now'); }
  }
  async function leavePractice(tab: Tab) { if (practising(tab.now.get()) && tab.leavePractice) { seen.add('back from the practice copy'); await does(() => tab.leavePractice!()); } }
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
      return `  ${now.link} shop ${short(now.shopId)} waits ${now.waiting} form ${short(tab.phone.entry?.id) ?? JSON.stringify(tab.phone.draft.values.name ?? '')} ${tab.phone.trouble ?? ''} | ${now.mine.map((m) => `${short(m.id)}@${short(m.shopId)}${m.tried ? ' tried' : ''}${m.taken ? ' taken' : ''}${m.refused ? ' refused' : ''}${m.heard ? ` heard ${m.heard.version}${m.heard.torn ? ' torn' : ''} ${m.heard.on && typeof m.heard.on === 'object' ? 'proven' : m.heard.on ?? ''}` : ''}=${statusOf(now, m.id, words, sccv).key}`).join(', ')}`;
    };
    process.stdout.write([`${what} ${world.offline ? 'offline ' : ''}${world.full ? 'full ' : ''}in ${short(b.live()[0]?.session.shop()?.shopId)}`, ...b.live().map(page), ...[...b.shops.values()].map((s) => `  = ${short(s.id)}${s.over ? ' over' : ''}${s.others ? ' others' : ''}: ${[...s.jobs.values()].map((j) => `${short(j.id)} ${j.kind} ${j.state}${j.stateVersion}`).join(', ')}`), `  kept ${b.written().map((m) => short(m.id)).join(',')} taken ${[...meant.taken].map(short).join(',')} thrown ${[...meant.thrown].map(short).join(',')} went ${[...b.out].map(([id, how]) => `${short(id)} ${how}`).join(', ')}`].join('\n') + '\n');
  }

  async function check(what: string) {
    await quiet();
    numbers();
    for (const what of b.happened) seen.add(what);
    for (const tab of b.live()) if (tab.blind && !tab.now.get().sees) seen.add('without the screen');
    for (const tab of b.live()) { if (tab.phone.status) seen.add(`status ${tab.phone.status.key}`); if (tab.phone.twice) seen.add('asked about two'); if (tab.phone.doubt) seen.add('asked about old words'); if (tab.phone.elsewhere) seen.add('asked about another shop'); if (tab.phone.trouble) seen.add(tab.phone.trouble); }
    for (const shop of b.shops.values()) for (const j of shop.jobs.values()) { seen.add(`job ${j.kind} ${j.state}`); if (j.state === 'saved' && !shop.holds(j.id, shop.moment)) seen.add('wrong receipt'); }
    if ([...wishes.values()].some((w) => w.twice)) seen.add('sent twice after the question');
    if (!b.live().length) seen.add('all pages died');
    if (b.late.length) seen.add('a late answer');
    if (b.live().length > 1) seen.add('two tabs');
    if (world.moves) seen.add('another tab took over');
    const all = broken(b, wishes, meant, words);
    // What a person typed stands in the form until it is taken, whatever they looked at in between.
    for (const tab of b.live()) { const wish = forms.get(tab); if (wish && !Object.values(tab.phone.draft.values).some((v) => v.startsWith(`${wish.tag} `))) all.push(`D: "${wish.tag}" stood in the form, and is not there any more`); }
    if (process.env.WHOLE_TRACE) trace(what);
    if (all.length) throw Error(all.join('\n'));
    if (!lasting && b.out.size) throw Error('D: a browser that keeps nothing sent something');
  }

  let slowReads = 0;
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
    Object.assign(world, { full: false, faults: false, forgets: false, dying: 0 });
    for (const tab of b.live()) await leavePractice(tab);
    await online(true);
    // Often one page stays open. It has to bring in what the closed ones left, without a reload.
    const stays = by.luck(50) ? by.of(b.live().length ? b.live() : [undefined]) : undefined;
    for (const tab of b.live()) if (tab !== stays) b.die(tab);
    for (const { run: answered } of b.late.splice(0)) answered();
    log.push(stays ? 'end, one page stays' : 'end');
    if (stays) seen.add('one page stays'); else open();
    if (stays?.socket?.behind) stays.socket.pipe.push(stays.socket.shop.picture());
    const [tab] = b.live() as [Tab];
    await quiet();
    if (!tab.now.get().working) { await does(() => tab.one.take()); await quiet(); }
    // A quiet page that was in the practice copy is there again.
    await leavePractice(tab);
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
    for (const { id, refused } of mine) {
      await does(() => tab.phone.show(id));
      await check('end');
      const key = tab.phone.status?.key;
      const job = shop.jobs.get(id);
      if (!job) { if (!refused) throw Error(`end: ${id} never came to the shop, and the page says ${key}`); continue; }
      // The shop did not find it once, and no newer picture or answer came since. The same when two things came under one version, and nothing newer since.
      const doubt = tab.doubts.has(id) || (b.unclear.get(id) ?? 0) >= job.stateVersion;
      const right = job.state === 'saved' ? (shop.holds(id, shop.moment) ? ['saved', ...(doubt ? ['unsure'] : [])] : ['unsure', 'refreshing', 'unknown'])
        // An answer that the contract does not read, or with the receipt of another entry, is thrown away whole, also when it says undone.
        : job.state === 'undone' && (job.receipt?.jobId !== id || !JobInSnapshot.safeParse({ id, kind: job.kind, state: job.state, stateVersion: job.stateVersion, receipt: job.receipt }).success) ? ['undone', 'refreshing', 'unknown', 'unsure']
          // It was taken back, and the undo itself is not among the jobs that this page was told of. So nothing proves it here.
          : [job.state, ...(job.state === 'undone' || doubt ? ['unsure'] : [])];
      // The shop said that it has no such number, a slow request came after that, and no picture was long enough to name the entry. Nobody told this page.
      if (b.denied.has(id) && !tab.heard.has(id)) right.push('dropped');
      if (![right].flat().includes(key as never)) throw Error(`end: the shop says ${job.state}, and the page says ${key}: ${id}`);
    }
    if (tab.now.get().waiting) throw Error(`end: ${tab.now.get().waiting} still waiting`);
    // Nothing of a customer is kept that the list does not show.
    const listed = b.written().map((m) => m.id);
    for (const row of await b.lines()) if (!listed.some((id) => row.includes(id))) throw Error(`end: kept in a line, and in no list: ${row}`);
  }
  return { run, clock, seen };
}
