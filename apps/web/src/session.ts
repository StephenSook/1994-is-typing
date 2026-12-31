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
  /** The person read that this one was not sent, or that nobody can tell. Only then may it go away with its shop. */
  seen?: boolean;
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

export interface Store { getItem(name: string): string | null; setItem(name: string, value: string): void; removeItem(name: string): void; lasting?: boolean }

/** A private window can refuse to keep anything. Then the page remembers until it is closed. */
function inMemory(): Store {
  const all = new Map<string, string>();
  return { lasting: false, getItem: (n) => all.get(n) ?? null, setItem: (n, v) => void all.set(n, v), removeItem: (n) => void all.delete(n) };
}

function safe(open: () => Store): Store {
  try {
    const store = open();
    store.setItem('1994:try', '1');
    store.removeItem('1994:try');
    return store;
  } catch {
    return inMemory();
  }
}

const LAST_JOBS = 12;
/** Why an entry is out of the line when nobody could say what became of it. It may be in the shop, so it keeps its number and is only asked about. */
export const UNKNOWN = 'unknown';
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
      store.setItem(`${name}:${part}`, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }

  let deviceId = read('device', '');
  if (!deviceId) write('device', (deviceId = newId()));
  const waiting = () => read<Mine[]>('waiting', []);
  const mine = () => read<Mine[]>('mine', []);
  const outboxes = () => read<string[]>('outboxes', []);
  const unsent = (e: Mine) => !e.taken && !e.sample && (e.kind === 'add' || e.kind === 'edit');

  return {
    deviceId,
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
      const [waits, last] = [waiting(), mine()];
      // The marks first: a shop of other people must never look like a copy of this visitor, and nothing written before may go there.
      if (!write('joined', shop.shopId) || !write('waiting', waits.map(leave)) || !write('mine', last.map(leave)) || !write('shop', shop)) {
        write('waiting', waits);
        write('mine', last);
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
    wait: (entry: Mine) => write('waiting', [...waiting().filter((e) => e.id !== entry.id), entry]),
    sent: (id: string) => write('waiting', waiting().filter((e) => e.id !== id)),
    /** The last jobs of this phone, the newest first. */
    mine,
    /** The list is short, but one that no shop has yet never falls out of it. */
    remember(entry: Mine) {
      return write('mine', [entry, ...mine().filter((e) => e.id !== entry.id)].filter((e, i) => i < LAST_JOBS || unsent(e)));
    },
    /** How many entries of this visitor no shop ever took. */
    unsent: () => new Set([...mine(), ...waiting()].filter(unsent).map((e) => e.id)).size,
    /** Adds what became known about an entry later, wherever it is kept. False: this browser has no room. */
    mark(id: string, more: Partial<Mine>) {
      const add = (e: Mine) => (e.id === id ? { ...e, ...more } : e);
      return (!waiting().some((e) => e.id === id) || write('waiting', waiting().map(add))) && write('mine', mine().map(add));
    },
    /** The shops before this one are over. What they took is gone with them. What they never took stays, to be used again. */
    leaveOldShops: (shopId: string) => void write('mine', mine().filter((e) => !e.shopId || e.shopId === shopId || unsent(e))),
    /** Somebody else may sit here next. So what an old shop never took goes too, as soon as the person has seen it and went on. */
    dropSeen: (shopId: string) => void write('mine', mine().filter((e) => !e.shopId || e.shopId === shopId || !e.seen)),
    /** The shops that have a database in this browser. Not every browser can list them. */
    outboxes,
    keepOutbox: (shopId: string) => outboxes().includes(shopId) || write('outboxes', [...outboxes(), shopId]),
    forgetOutbox: (shopId: string) => void write('outboxes', outboxes().filter((id) => id !== shopId)),
    /** The book that these entries were typed into is thrown away. */
    empty() { write('waiting', []); write('mine', []); },
    setting: (which: string) => store.getItem(`${name}:set:${which}`),
    /** The visitor is gone. Whatever still runs for this visit writes nothing any more. Gives the names of its databases. */
    end() {
      visit.over = true;
      const shops = [...outboxes(), read<GuestShop | null>('shop', null)?.shopId, ...mine().map((e) => e.shopId)].filter((id) => id !== undefined);
      return ['1994:practice', ...new Set(shops.map(outboxOf))];
    },
    keepSetting(which: string, value: string) { if (!visit.over) try { store.setItem(`${name}:set:${which}`, value); } catch { /* It still works for this visit. */ } },
  };
}
export type Session = ReturnType<typeof openSession>;
