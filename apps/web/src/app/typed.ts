// The words in the form, for the time between a page that broke and the next load: tabStore.ts.
import type { Form } from '@1994/contract';
import type { Reader } from '../phone/rules';
import { isEmpty, onlyOwn, type Draft } from './entry';
import { typed } from './tabStore';

/** `kind` stands beside the draft, so that a change whose record got lost is no new entry. `shop` = where it was typed. */
interface Typed { form: string; kind: 'add' | 'edit'; shop?: string; draft: Draft }

export function typedNow(draft: Draft, form: Form, fields: Parameters<typeof onlyOwn>[1], reader: Reader) {
  // Nothing that the shop told goes into a store: that is read again.
  typed.drawn(() => (isEmpty(draft) ? undefined : { form: form.id, kind: draft.row ? 'edit' : 'add', shop: draft.shopId, draft: onlyOwn(draft, fields, reader) } satisfies Typed));
}
/** They come back in the same form and the same shop, and as what they were. Words from before there was a shop belong to none yet. */
export function typedBefore(at: Form, here: string | undefined): Draft | undefined {
  try {
    const { form, kind, shop, draft } = typed.before() as Typed;
    const whole = Array.isArray(draft.unsure) && Object.values(draft.values).every((v) => typeof v === 'string') && shop === draft.shopId && (kind === 'edit' ? typeof draft.row!.key === 'string' : kind === 'add' && !draft.row);
    return whole && form === at.id && (!shop || shop === here) ? draft : undefined;
  } catch { return undefined; }
}
