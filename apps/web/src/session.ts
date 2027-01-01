// Who is visiting, and where the servers are. Everything that must outlive a reload of the page is kept here.
import type { GuestShop, JobKind, Vals } from '@1994/contract';

export interface Addresses { url: string; key: string; gate: string }

/** The addresses come from the build. Without all three there is no old computer to talk to, and the page says so. */
export function addresses(env: Record<string, unknown>, here: string): Addresses | null {
  const text = (name: string) => (typeof env[name] === 'string' ? env[name].trim() : '');
  const [url, key, gate] = [text('VITE_BACKEND_URL'), text('VITE_BACKEND_KEY'), text('VITE_GATE_URL')];
  if (!url || !key || !gate) return null;
  // "/gate" means the same host as the page.
  const whole = (address: string) => new URL(address, here).href.replace(/\/$/, '');
  return { url: whole(url), key, gate: whole(gate) };
}

/** One entry of this visitor. The values stay on this phone, so that "Change it" works after a reload. */
export interface Mine {
  id: string;
  /** The shop it was written for, open or just ended. None: this phone had no shop yet. */
  shopId?: string;
  /** That shop has it. From here on only the shop knows what became of it. */
  taken?: boolean;
  /** It went out to that shop. Without an answer nobody can say that the shop does not have it. */
  tried?: boolean;
  /** That shop had it, and said later that it has no such number. So nobody can say what became of it. */
  gone?: boolean;
  /** Up to this version the words of the machine about it are older than the last question, so they prove nothing any more. */
  since?: number;
  /** When this entry of this phone was proven saved in its shop. Nothing out of the book stands here. Only `markOf` says what it is. */
  proven?: number;
  /** How often there was a new question or a new doubt. An answer to a question from before the last one counts no more. */
  asked?: number;
  /** The preview that a person said yes to, and until when its request can still arrive. */
  preview?: string;
  until?: number;
  /** In which order the days in `values` are written, by the key of their box. */
  orders?: Record<string, 'dmy' | 'mdy' | 'ymd'>;
  /** That shop said a clear no to it, so it is not there. */
  refused?: boolean;
  /** What a job without a form of its own is about: an entry to take back, a copy to put back. The same wish keeps the same number. */
  of?: string;
  /** The key of the record that goes away with the entry it takes back, from the preview that the person said yes to. */
  goneRow?: string;
  /** The first entry that had these words. All that were made from it share its number here. */
  kin?: string;
  /** The numbers under which these words may be in the book. */
  heirs?: string[];
  /** This browser went to another shop before that one had it. */
  left?: boolean;
  kind: JobKind;
  formId: string;
  formVersion: number;
  /** As the person wrote them. */
  values: Vals;
  /** As they go to the old program. */
  send: Vals;
  /** The page typed this one by itself, to show how it works. */
  sample?: boolean;
  /** Set for a change of a record that was already there. */
  row?: { key: string; rowVersion: number; seenHash: string };
  /** All of that record as it was opened, so that a refused change can go on where it was. */
  was?: Vals;
  /** What the person saw on the old screen when the check could not tell. It is a note and changes nothing. */
  noted?: 'there' | 'missing';
}

export interface Store { getItem(name: string): string | null; setItem(name: string, value: string): void; removeItem(name: string): void; key(n: number): string | null; readonly length: number; lasting?: boolean }

/** The shop of this browser. `joined` = it belongs to other people, and `before` is the one that this browser was in then. */
type KeptShop = GuestShop & { joined?: boolean; before?: string };

/** A private window can refuse to keep anything. Then the page remembers until it is closed. */
function inMemory(): Store {
  const all = new Map<string, string>();
  return { lasting: false, getItem: (n) => all.get(n) ?? null, setItem: (n, v) => void all.set(n, v), removeItem: (n) => void all.delete(n), key: (n) => [...all.keys()][n] ?? null, get length() { return all.size; } };
}

/** `full` = this browser lets us read what it has, and keeps nothing more. */
function safe(open: () => Store): { store: Store; full: boolean } {
  let store: Store | undefined;
  try {
    store = open();
    store.setItem('1994:try', '1');
    if (store.getItem('1994:try') === '1') {
      store.removeItem('1994:try');
      return { store, full: false };
    }
  } catch { /* It may still be read. */ }
  try {
    for (let n = 0; store && n < store.length; n++) if (store.key(n)?.startsWith('1994:')) return { store, full: true };
  } catch { /* Not even that. */ }
  return { store: inMemory(), full: false };
}

/** Entries that no shop said yes to, apart: they never left this phone, they left it and nobody knows more, or the shop said no. */
export interface Unsent { never: number; unknown: number; refused: number }

const LAST_JOBS = 12;
/** Why an entry is out of the line when nobody could say what became of it. It may be in the shop, so it keeps its number and is only asked about. */
export const UNKNOWN = 'unknown';
/** The database that knows which tab shows the example. */
export const SAMPLE = '1994:sample';
/** The database with the entries that are on their way to one shop. */
export const outboxOf = (shopId: string) => `1994:outbox:${shopId}`;

/** `name` keeps two of them apart in one browser: what was meant for a shop, and what was meant for the practice copy. */
export function openSession(open: () => Store = () => localStorage, now: () => number = Date.now, newId: () => string = () => crypto.randomUUID(), name = '1994', visit = { over: false }) {
  const { store, full } = safe(open);
  function read<T>(part: string, none: T): T {
    try {
      return (JSON.parse(store.getItem(`${name}:${part}`) ?? 'null') as T | null) ?? none;
    } catch {
      return none;
    }
  }
  /** False when the phone is full. The caller must then not promise that the entry is kept. */
  function write(part: string, value: unknown): boolean {
    if (visit.over) return false;
    try {
      const text = JSON.stringify(value);
      // What is there already needs no room.
      if (store.getItem(`${name}:${part}`) === text) return true;
      store.setItem(`${name}:${part}`, text);
      // Some browsers say yes and keep nothing.
      return store.getItem(`${name}:${part}`) === text;
    } catch {
      return false;
    }
  }

  /**
   * A list in which each thing has a name of its own in the store, and `at` for its place. Two tabs can write in the same moment, and a list that
   * is written as a whole then loses what the other tab put in.
   */
  function shelf<T>(part: string, idOf: (it: T) => string, newestFirst = false) {
    const full = (id: string) => `${name}:${part}:${id}`;
    /** The whole list under one name, as earlier versions kept it. A tab that is still open can go on writing it, so it is read for ever and only added to.
     *  Nothing but one single entry is ever taken out of it. */
    const whole = () => read<T[]>(part, []).map((it, i, all) => ({ it, at: newestFirst ? all.length - i : i + 1 }));
    function rows() {
      const own = new Map<string, { it: T; at: number }>(whole().map((row) => [idOf(row.it), row]));
      for (let n = 0; n < store.length; n++) {
        const key = store.key(n);
        const row = key?.startsWith(full('')) && read<{ it: T; at: number } | null>(key.slice(name.length + 1), null);
        if (row) own.set(idOf(row.it), row);
      }
      return [...own.values()].sort((a, b) => (newestFirst ? b.at - a.at : a.at - b.at));
    }
    const put = (it: T, at = Math.max(now(), ...rows().map((row) => row.at + 1))) => write(`${part}:${idOf(it)}`, { at, it });
    const keepWhole = (left: T[]) => { if (left.length) return write(part, left); store.removeItem(`${name}:${part}`); return true; };
    /** False: it is still there. */
    function take(id: string): boolean {
      if (visit.over) return false;
      try {
        const old = whole();
        const left = old.filter((row) => idOf(row.it) !== id);
        if (left.length < old.length && !keepWhole(left.map((row) => row.it))) return false;
        store.removeItem(full(id));
        return true;
      } catch { return false; }
    }
    return { rows, put, take, all: () => rows().map((row) => row.it) };
  }

  const firstId = read('device', '') || newId();
  if (!read('device', '')) write('device', firstId);
  const waits = shelf<Mine>('waiting', (e) => e.id);
  const last = shelf<Mine>('mine', (e) => e.id, true);
  const lines = shelf<string>('outboxes', (id) => id);
  const outboxes = lines.all;
  const written = (e: Mine) => !e.sample && (e.kind === 'add' || e.kind === 'edit');
  const unsent = (e: Mine) => (!e.taken || !!e.gone) && written(e);
  /** What became known of an entry and had no room in the store. This page acts on it all the same. */
  const unwritten = new Map<string, Partial<Mine>>();
  const keptShop = () => read<KeptShop | null>('shop', null);
  /** An earlier version kept the mark of an invitation beside the shop, and not in it. */
  const isJoined = (shop: KeptShop) => !!shop.joined || shop.shopId === read('joined', '');
  /** In the shop of an invitation an entry from before is one that this browser left. Nobody has to write that down first, so nothing can go wrong with it. */
  function asKnown(all: Mine[]): Mine[] {
    const shop = keptShop();
    const before = shop && isJoined(shop) ? shop.before ?? 'none' : undefined;
    return all.map((row) => {
      const e = unwritten.has(row.id) ? { ...row, ...unwritten.get(row.id) } : row;
      return before !== undefined && !e.left && unsent(e) && (!e.shopId || e.shopId === before) && e.shopId !== shop!.shopId ? { ...e, shopId: before, left: true } : e;
    });
  }
  const waiting = () => asKnown(waits.all());
  const mine = () => asKnown(last.all());
  /** What a person wrote is only accepted where it outlives the page. The example, and a job without words of its own, may go with it. */
  const keeps = (e: Mine) => store.lasting !== false || !written(e);

  return {
    name,
    /** Two tabs that are the first ones in the same moment agree on the number that stayed. */
    get deviceId() { return (!visit.over && read('device', '')) || firstId; },
    /** False when this browser keeps nothing after the page is closed. */
    lasting: store.lasting !== false,
    /** There was no room for one more word when this page began. What was kept before is here all the same. */
    full,
    /** The same browser, for the practice copy. No entry goes from one to the other. */
    practice: () => openSession(open, now, newId, `${name}:practice`, visit),
    /** The visitor's own copy of the shop, while it still runs. */
    shop(): GuestShop | null {
      const shop = keptShop();
      return shop && Date.parse(shop.endsAt) > now() ? { shopId: shop.shopId, guestCredential: shop.guestCredential, endsAt: shop.endsAt } : null;
    },
    /** What is known of that same shop already stays with it. */
    keepShop(shop: GuestShop) { const old = keptShop(); return write('shop', old?.shopId === shop.shopId ? { ...old, ...shop } : shop); },
    /** Only that one. Another tab may have gone to a different shop since then. */
    forgetShop(shopId: string) {
      if (keptShop()?.shopId !== shopId) return;
      // What this browser left for an invitation follows from the shop so far. So it is written down before that goes.
      for (const list of [waits, last]) for (const { it, at } of list.rows()) {
        const e = asKnown([it])[0]!;
        if (e.left && !it.left && !list.put(e, at)) unwritten.set(e.id, { ...unwritten.get(e.id), shopId: e.shopId, left: true });
      }
      store.removeItem(`${name}:shop`);
    },
    /** The shop that this browser was invited to, while it is in it. It belongs to other people, so nothing goes there without a tap. */
    joined(): string | null {
      const shop = this.shop() && keptShop();
      return shop && isJoined(shop) ? shop.shopId : null;
    },
    /** To the shop of an invitation. What the shop before never took stays here, and goes nowhere by itself. False: this browser has no room. */
    join(shop: GuestShop): boolean {
      const old = keptShop();
      const again = old?.shopId === shop.shopId;
      // One record says all of it in one step: which shop, that it belongs to other people, and where this browser was before. Without it nothing has changed.
      if (!write('shop', { ...shop, joined: true, before: again ? (isJoined(old) ? old.before : undefined) : old?.shopId } satisfies KeptShop)) return false;
      // The rest only helps: the marks for the time after the next shop, and the old place of the mark for a tab that still has the page of yesterday.
      for (const list of [waits, last]) for (const { it, at } of list.rows()) if (unsent(it) && !it.left && it.shopId !== shop.shopId) list.put({ ...it, shopId: it.shopId ?? old?.shopId ?? 'none', left: true }, at);
      write('joined', shop.shopId);
      // Nobody asked for an example in the book of somebody else.
      if (!read('sample', '')) write('sample', 'none');
      this.leaveOldShops(shop.shopId);
      return true;
    },
    /** The one example that goes in by itself. Kept, so that a reload does not send a second one. */
    sample(): string | null { return read<string | null>('sample', null) ?? (this.joined() ? 'none' : null); },
    keepSample: (jobId: string) => write('sample', jobId),
    /** Entries that no shop has yet. */
    waiting,
    wait: (entry: Mine) => keeps(entry) && waits.put(entry),
    sent: (id: string) => waits.take(id),
    /** The last jobs of this phone, the newest first. */
    mine,
    /** What a page in this shop may show. When this browser went to another shop, the entries over there are for the page that is there. */
    list(shopId?: string) {
      const other = this.shop()?.shopId;
      return mine().filter((e) => !shopId || !e.shopId || e.shopId === shopId || e.shopId !== other);
    },
    /** The list is short, but one that no shop has yet never falls out of it. */
    remember(entry: Mine) {
      if (!keeps(entry) || !last.put(entry)) return false;
      for (const e of mine().slice(LAST_JOBS)) if (!unsent(e)) last.take(e.id);
      return true;
    },
    /** Takes one out: it could not be kept, its words are kept again under another number, or a person throws it away. Nothing else takes an entry
     *  away that no shop has. False: it is still in the list. */
    drop: (id: string) => waits.take(id) && last.take(id) && (unwritten.delete(id), true),
    /** How many entries are only on this phone and still go to this shop, or to the first one there is. One that went out is not among them. */
    toGo(shopId?: string): number {
      const here = shopId ?? this.shop()?.shopId;
      return mine().filter((e) => unsent(e) && !e.tried && !e.refused && (!e.shopId || e.shopId === here)).length;
    },
    /** The entries of this visitor that no shop took, as far as this phone knows. */
    unsent(): Unsent {
      const all = [...new Map([...waiting(), ...mine()].filter(unsent).map((e) => [e.id, e])).values()];
      const refused = all.filter((e) => e.refused).length;
      const unknown = all.filter((e) => e.tried && !e.refused).length;
      return { never: all.length - refused - unknown, unknown, refused };
    },
    /** Adds what became known about an entry later, wherever it is kept. False: this browser has no room. */
    mark(id: string, more: Partial<Mine>) {
      const all = { ...unwritten.get(id), ...more };
      const done = !visit.over && [waits, last].every((list) => list.rows().every(({ it, at }) => it.id !== id || list.put({ ...it, ...all }, at)));
      if (done) unwritten.delete(id);
      return done;
    },
    /** The same for what is known already, whether there is room or not. What the store does not take, this page remembers until it is closed. */
    know(id: string, more: Partial<Mine>) { if (!this.mark(id, more)) unwritten.set(id, { ...unwritten.get(id), ...more }); },
    /** The shops before this one are over. Of the entries before only what they never took stays in the list, to be used again. */
    leaveOldShops(shopId: string) { for (const e of mine()) if (e.shopId && e.shopId !== shopId && !unsent(e)) last.take(e.id); },
    /** The shops that have a database in this browser. Not every browser can list them. */
    outboxes,
    keepOutbox: (shopId: string) => outboxes().includes(shopId) || lines.put(shopId),
    forgetOutbox: (shopId: string) => void lines.take(shopId),
    /** The book that these entries were typed into is thrown away. */
    empty() { for (const e of [...waiting(), ...mine()]) this.drop(e.id); },
    setting: (which: string) => store.getItem(`${name}:set:${which}`),
    /** The visitor is gone. Whatever still runs for this visit writes nothing any more. Gives the names of its databases. */
    end() {
      visit.over = true;
      const shops = [...outboxes(), keptShop()?.shopId, ...mine().map((e) => e.shopId)].filter((id) => id !== undefined);
      return ['1994:practice', SAMPLE, ...new Set(shops.map(outboxOf))];
    },
    keepSetting(which: string, value: string) { if (!visit.over) try { store.setItem(`${name}:set:${which}`, value); } catch { /* It still works for this visit. */ } },
  };
}
export type Session = ReturnType<typeof openSession>;
