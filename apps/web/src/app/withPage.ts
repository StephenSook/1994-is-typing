import type { Form } from '@1994/contract';
import { typedSoFar } from '../desk/oldText';
import type { Page } from '../phone/page';
import { boxNow, type Now } from './now';

/** What changes for the whole page when somebody said something new about the shop. */
export function withPage(before: Now, page: Page, form: Form): Partial<Now> {
  const box = boxNow({ ...before, page });
  const at = box && form.fields.find((f) => f.key === box.key)?.box.at;
  return {
    page,
    askedAt: page.screen || !before.sees ? undefined : before.askedAt,
    typed: at && page.screen ? typedSoFar(page.screen, at) : undefined,
    link: page.needSnapshot ? before.link : 'open',
    quietFrom: page.needSnapshot ? before.quietFrom : undefined,
  };
}
