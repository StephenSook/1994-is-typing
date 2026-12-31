// The one marked example that shows a new visitor how it works. Loaded after the first screen.
import type { Field, Form, Vals } from '@1994/contract';
import { check, type Reader } from '../phone/rules';
import { SAMPLE, type Mine, type Session } from '../session';
import { exampleFor } from './example';
import type { Line, NowStore } from './now';

/** True for one tab of this browser, and only the first time. A look and a note in the other store are two steps, and another tab can come between them. Adding one row is one step for all tabs. */
const claim = (id: string) => new Promise<boolean>((done, fail) => {
  const ask = indexedDB.open(SAMPLE, 1);
  ask.onupgradeneeded = () => void ask.result.createObjectStore('claims');
  ask.onerror = () => fail(ask.error);
  ask.onsuccess = () => {
    const db = ask.result;
    // "Forget everything" in another tab does not wait for this one.
    db.onversionchange = () => db.close();
    const tx = db.transaction('claims', 'readwrite');
    tx.objectStore('claims').add(1, id);
    tx.oncomplete = () => { db.close(); done(true); };
    // Somebody has it already, or there is no room. Then this tab sends none.
    tx.onabort = () => { db.close(); done(false); };
  };
});

/** What this tab got stays its own, so a line that broke right after it does not cost the visitor the example. */
const claims = new WeakMap<Session, Promise<boolean>>();
const mayShow = (session: Session) => {
  const known = claims.get(session) ?? claim(session.name);
  claims.set(session, known);
  return known;
};

interface Options { session: Session; store: NowStore; line: () => Promise<Line>; form: Form; fields: readonly Field[]; fixed: Vals; reader: Reader; /** The person can have begun, or the shop can have gone, while this was on its way. */ late: () => unknown }

/** Writes the example down and sends it, or does nothing when it is not for this tab to send. */
export async function takeSample({ session, store, line, form, fields, fixed, reader, late }: Options): Promise<void> {
  if (late() || !(await mayShow(session)) || late()) return;
  const values = exampleFor(form, fields, 0, reader);
  const send = { ...fixed, ...Object.fromEntries(fields.filter((f) => values[f.key]).map((f) => [f.key, check(f, form.text, values[f.key]!, reader).send ?? ''])) };
  const entry: Mine = { id: crypto.randomUUID(), kind: 'add', formId: form.id, formVersion: form.version, values, send, sample: true };
  // The mark comes first. A page that is closed right here has then sent none, never two.
  if (!session.keepSample(entry.id) || !session.remember(entry)) return;
  store.set({ mine: session.mine() });
  await (await line()).send(entry);
}
