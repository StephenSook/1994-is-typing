// What stands in the form when the page breaks while it is drawn. React takes the whole page away then, so the words wait in this tab until the page is loaded again.
import type { Form } from '@1994/contract';
import type { Reader } from '../phone/rules';
import { isEmpty, onlyOwn, type Draft } from './entry';

const NAME = '1994:typed';
/** `kind` stands beside the draft, so that a change whose record got lost is no new entry. `shop` = where it was typed. */
interface Typed { form: string; kind: 'add' | 'edit'; shop?: string; draft: Draft }
const nothing = (): Typed | undefined => undefined;
/** The form as it was drawn last, so without the one thing that the page broke on. */
let last = nothing;

/** Called each time the page was drawn. */
export function typedNow(draft: Draft, form: Form, fields: Parameters<typeof onlyOwn>[1], reader: Reader) {
  // Nothing that the shop told goes into a store: that is read again.
  last = () => (isEmpty(draft) ? undefined : { form: form.id, kind: draft.row ? 'edit' : 'add', shop: draft.shopId, draft: onlyOwn(draft, fields, reader) });
}
/** False: this browser does not keep them. */
export function keepTyped(): boolean {
  const typed = last();
  if (!typed) return true;
  try {
    const text = JSON.stringify(typed);
    sessionStorage.setItem(NAME, text);
    return sessionStorage.getItem(NAME) === text;
  } catch { return false; }
}
/** They come back in the same form and the same shop, and as what they were. Words from before there was a shop belong to none yet. */
export function typedBefore(at: Form, here: string | undefined): Draft | undefined {
  try {
    const { form, kind, shop, draft } = JSON.parse(sessionStorage.getItem(NAME)!) as Typed;
    const whole = Array.isArray(draft.unsure) && Object.values(draft.values).every((v) => typeof v === 'string') && shop === draft.shopId && (kind === 'edit' ? typeof draft.row!.key === 'string' : kind === 'add' && !draft.row);
    return whole && form === at.id && (!shop || shop === here) ? draft : undefined;
  } catch { return undefined; }
}
/** They stand in the form again, so the store has nothing to keep. */
export function dropTyped() {
  try { sessionStorage.removeItem(NAME); } catch { /* nothing was kept */ }
}
/** Somebody else comes now. Called before their page is drawn, because that one can break too. */
export function forgetTyped() {
  last = nothing;
  dropTyped();
}
