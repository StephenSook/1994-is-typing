import type { Form, JobInSnapshot } from '@1994/contract';
import { typedSoFar } from '../desk/oldText';
import type { Page } from '../phone/store';
import { boxNow, settled, type Now } from './now';

/** What changes for the whole page when the machine said something new. */
export function withPage(before: Now, page: Page, form: Form): Partial<Now> {
  // A book that went to another version can have undone an entry, so an old answer of the database counts no more. The first picture of a
  // shop is such a change too: nobody knows which book the answers from before it were about.
  // An entry that was still on its way goes on without a new book. So after each picture only what was over by then is still known.
  const { answers: had } = before;
  const answers = before.page?.headRev !== page.headRev ? new Map<string, JobInSnapshot>()
    : before.page.eventNo !== page.eventNo ? new Map([...had].filter(([, job]) => settled(job))) : had;
  const box = boxNow({ ...before, page });
  const at = box && form.fields.find((f) => f.key === box.key)?.box.at;
  return {
    page, answers,
    askedAt: page.screen || !before.sees ? undefined : before.askedAt,
    typed: at && page.screen ? typedSoFar(page.screen, at) : undefined,
    link: page.needSnapshot ? before.link : 'open',
    quietFrom: page.needSnapshot ? before.quietFrom : undefined,
  };
}
