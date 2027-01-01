import type { Form, JobInSnapshot } from '@1994/contract';
import { typedSoFar } from '../desk/oldText';
import { highest, type Page } from '../phone/store';
import type { Session } from '../session';
import { boxNow, jobOf, settled, type Now, type NowStore } from './now';

/** What changes for the whole page when the machine said something new. */
export function withPage(before: Now, said: Page, form: Form): Partial<Now> {
  // A book that went to another version can have undone an entry, so an old answer of the database counts no more. The first picture of a
  // shop is such a change too: nobody knows which book the answers from before it were about.
  // An entry that was still on its way goes on without a new book. So after each picture only what was over by then is still known.
  const { answers: had } = before;
  const answers = before.page?.headRev !== said.headRev ? new Map<string, JobInSnapshot>()
    : before.page.eventNo !== said.eventNo ? new Map([...had].filter(([, job]) => settled(job))) : had;
  // The machine can be behind the database. What it says of an entry that is known to be further is not shown, and that entry is asked about.
  const heard = highest(before.heard ?? new Map(), had.values());
  const page = { ...said, jobs: new Map(said.jobs), omitted: new Map(said.omitted) };
  for (const [id, version] of heard) {
    if ((page.jobs.get(id)?.stateVersion ?? 0) >= version) continue;
    page.jobs.delete(id);
    page.omitted.set(id, Math.max(version, page.omitted.get(id) ?? 0));
  }
  const box = boxNow({ ...before, page });
  const at = box && form.fields.find((f) => f.key === box.key)?.box.at;
  return {
    page, answers, heard,
    askedAt: page.screen || !before.sees ? undefined : before.askedAt,
    typed: at && page.screen ? typedSoFar(page.screen, at) : undefined,
    link: page.needSnapshot ? before.link : 'open',
    quietFrom: page.needSnapshot ? before.quietFrom : undefined,
  };
}

/** What waits for a person to decide. */
const UNSURE = new Set<JobInSnapshot['state']>(['unsure', 'set_aside', 'conflict']);

/** The list of this phone is short. An entry that a person has to decide about stays on it until that is done, however many come after it. */
export function keepsUnsure(session: Session, now: NowStore) {
  let changed = false;
  for (const { id, unsure, noted } of session.mine()) {
    const state = jobOf(now.get(), id)?.state;
    // Who saw it on the old screen has decided.
    if (state && (UNSURE.has(state) && noted !== 'there') !== !!unsure) changed = session.mark(id, { unsure: !unsure || undefined }) || changed;
  }
  if (changed) now.set({ mine: session.list(now.get().shopId) });
}
