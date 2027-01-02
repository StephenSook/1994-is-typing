// What stands in the form when the page breaks while it is drawn. React takes the whole page away then, so the words wait in this tab until the page is loaded again.
import { isEmpty, onlyOwn, type Draft } from './entry';

const NAME = '1994:typed';
/** The form as it was drawn last, so without the one thing that the page broke on. */
let last: () => Draft | undefined = () => undefined;

/** Called each time the page was drawn. From then on the words stand in the form, and nowhere else. */
export function typedNow(draft: Draft, fields: Parameters<typeof onlyOwn>[1], reader: Parameters<typeof onlyOwn>[2]) {
  // Nothing that the shop told goes into a store: that is read again.
  last = () => (isEmpty(draft) ? undefined : onlyOwn(draft, fields, reader));
}
/** False: this browser does not keep them. */
export function keepTyped(): boolean {
  const draft = last();
  if (!draft) return true;
  try {
    const text = JSON.stringify(draft);
    sessionStorage.setItem(NAME, text);
    return sessionStorage.getItem(NAME) === text;
  } catch { return false; }
}
export function typedBefore(): Draft | undefined {
  try {
    const draft = JSON.parse(sessionStorage.getItem(NAME) ?? 'null') as Draft | null;
    return draft && Array.isArray(draft.unsure) && Object.values(draft.values).every((v) => typeof v === 'string') ? draft : undefined;
  } catch { return undefined; }
}
export function dropTyped() {
  try { sessionStorage.removeItem(NAME); } catch { /* nothing was kept */ }
}
