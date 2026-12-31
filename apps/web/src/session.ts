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
  /** That shop said a clear no to it, so it is not there. */
  refused?: boolean;
  /** What a job without a form of its own is about: an entry to take back, a copy to put back. The same wish keeps the same number. */
  of?: string;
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

/** A private window can refuse to keep anything. Then the page remembers until it is closed. */
function inMemory(): Store {
  const all = new Map<string, string>();
  return { lasting: false, getItem: (n) => all.get(n) ?? null, setItem: (n, v) => void all.set(n, v), removeItem: (n) => void all.delete(n), key: (n) => [...all.keys()][n] ?? null, get length() { return all.size; } };
}

function safe(open: () => Store): Store {
  try {
    const store = open();
    store.setItem('1994:try', '1');
    if (store.getItem('1994:try') !== '1') return inMemory();
    store.removeItem('1994:try');
    return store;
  } catch {
    return inMemory();
  }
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
  const store = safe(open);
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
    /** The whole list under one name, as earlier versions kept it. */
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
    // Each thing of the old list gets its own name first, and only then the list goes. A page that dies in between does the rest the next time.
    const old = whole();
    if (old.length) keepWhole(old.filter(({ it, at }) => store.getItem(full(idOf(it))) === null && !put(it, at)).map((row) => row.it));
    return { rows, put, take, all: () => rows().map((row) => row.it) };
  }

  const firstId = read('device', '') || newId();
  if (!read('device', '')) write('device', firstId);
  const waits = shelf<Mine>('waiting', (e) => e.id);
  const last = shelf<Mine>('mine', (e) => e.id, true);
  const lines = shelf<string>('outboxes', (id) => id);
  const [waiting, mine, outboxes] = [waits.all, last.all, lines.all];
  const written = (e: Mine) => !e.sample && (e.kind === 'add' || e.kind === 'edit');
  const unsent = (e: Mine) => (!e.taken || !!e.gone) && written(e);
  /** What a person wrote is only accepted where it outlives the page. The example, and a job without words of its own, may go with it. */
  const keeps = (e: Mine) => store.lasting !== false || !written(e);

  return {
    name,
    /** Two tabs that are the first ones in the same moment agree on the number that stayed. */
    get deviceId() { return (!visit.over && read('device', '')) || firstId; },
    /** False when this browser keeps nothing after the page is closed. */
    lasting: store.lasting !== false,
    /** The same browser, for the practice copy. No entry goes from one to the other. */
    practice: () => openSession(open, now, newId, `${name}:practice`, visit),
    /** The visitor's own copy of the shop, while it still runs. */
    shop(): GuestShop | null {
      const shop = read<GuestShop | null>('shop', null);
      return shop && Date.parse(shop.endsAt) > now() ? shop : null;
    },
    keepShop: (shop: GuestShop) => write('shop', shop),
    /** Only that one. Another tab may have gone to a different shop since then. */
    forgetShop(shopId: string) { if (read<GuestShop | null>('shop', null)?.shopId === shopId) store.removeItem(`${name}:shop`); },
    /** The shop that this browser was invited to, while it is in it. It belongs to other people, so nothing goes there without a tap. */
    joined(): string | null {
      const shop = this.shop();
      return shop && shop.shopId === read('joined', '') ? shop.shopId : null;
    },
    /** To the shop of an invitation. What the shop before never took stays here, and goes nowhere by itself. False: this browser has no room. */
    join(shop: GuestShop): boolean {
      const before = read<GuestShop | null>('shop', null)?.shopId ?? 'none';
      const leave = (e: Mine): Mine => (unsent(e) && e.shopId !== shop.shopId ? { ...e, shopId: e.shopId ?? before, left: true } : e);
      const marked = [waits, last].flatMap((list) => list.rows().map((row) => ({ list, ...row, next: leave(row.it) }))).filter((row) => row.next !== row.it);
      // The marks first: a shop of other people must never look like a copy of this visitor, and nothing written before may go there.
      if (!write('joined', shop.shopId) || !marked.every(({ list, next, at }) => list.put(next, at)) || !write('shop', shop)) {
        for (const { list, it, at } of marked) list.put(it, at);
        return false;
      }
      // Nobody asked for an example in the book of somebody else.
      if (!read('sample', '')) write('sample', 'none');
      this.leaveOldShops(shop.shopId);
      return true;
    },
    /** The one example that goes in by itself. Kept, so that a reload does not send a second one. */
    sample: () => read<string | null>('sample', null),
    keepSample: (jobId: string) => write('sample', jobId),
    /** Entries that no shop has yet. */
    waiting,
    wait: (entry: Mine) => keeps(entry) && waits.put(entry),
    sent: waits.take,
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
    drop: (id: string) => waits.take(id) && last.take(id),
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
      return !visit.over && [waits, last].every((list) => list.rows().every(({ it, at }) => it.id !== id || list.put({ ...it, ...more }, at)));
    },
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
      const shops = [...outboxes(), read<GuestShop | null>('shop', null)?.shopId, ...mine().map((e) => e.shopId)].filter((id) => id !== undefined);
      return ['1994:practice', SAMPLE, ...new Set(shops.map(outboxOf))];
    },
    keepSetting(which: string, value: string) { if (!visit.over) try { store.setItem(`${name}:set:${which}`, value); } catch { /* It still works for this visit. */ } },
  };
}
export type Session = ReturnType<typeof openSession>;
