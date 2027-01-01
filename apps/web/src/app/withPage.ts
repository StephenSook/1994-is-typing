import type { Form, JobInSnapshot } from '@1994/contract';
import { typedSoFar } from '../desk/oldText';
import { highest, type Page } from '../phone/store';
import { boxNow, settled, type Now } from './now';

/** What changes for the whole page when the machine said something new. */
export function withPage(before: Now, said: Page, form: Form): Partial<Now> {
  // A book that went to another version can have undone an entry, so an old answer of the database counts no more. The first picture of a
  // shop is such a change too: nobody knows which book the answers from before it were about.
  // An entry that was still on its way goes on without a new book. So after each picture only what was over by then is still known.
  const { answers: had } = before;
  const kept = before.page?.headRev !== said.headRev ? new Map<string, JobInSnapshot>()
    : before.page.eventNo !== said.eventNo ? new Map([...had].filter(([, job]) => settled(job))) : had;
  // Nobody can read what the machine says of these now, so what the database said before counts no more either.
  const fresh = [...said.unread].filter(([id, job]) => before.page?.unread.get(id) !== job).map(([id]) => id);
  const answers = fresh.some((id) => kept.has(id)) ? new Map([...kept].filter(([id]) => !fresh.includes(id))) : kept;
  // The machine can be behind the database. What it says of an entry that is known to be further is not shown, and that entry is asked about.
  const heard = highest(before.heard ?? new Map(), had.values());
  const page = { ...said, jobs: new Map(said.jobs), omitted: new Map(said.omitted) };
  for (const [id, version] of heard) {
    if ((page.jobs.get(id)?.stateVersion ?? 0) >= version) continue;
    const mark = said.unread.get(id);
    if (mark && (answers.get(id)?.stateVersion ?? 0) < version) { page.jobs.set(id, { ...mark, stateVersion: version }); continue; }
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
