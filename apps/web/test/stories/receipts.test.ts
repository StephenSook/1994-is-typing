// The shared table of receipts: may this device say Saved? The phones answer the same file. See packages/contract/stories/README.md.
import { JobInSnapshot, type Form, type JobAnswer, type Role } from '@1994/contract';
import { expect, it } from 'vitest';
import file from '../../../../packages/contract/stories/receipts.json';
import { atRest, openNow, savedBy, told } from '../../src/app/now';
import { customer, sccv } from '../../src/app/programs/sccv';
import { statusOf } from '../../src/app/usePhone';
import { copiesOf } from '../../src/look/desktop/copies';
import { fits } from '../../src/phone/match';
import { initial, type Page } from '../../src/phone/page';
import { answer } from '../../src/phone/store';
import type { Mine } from '../../src/session';
import { loadWords } from '../../src/words';

/** A file with fewer cases than it had is not a file that we agree with. */
const CASES = 174;
const KEYS = ['name', 'sent', 'hiddenFor', 'formWithout', 'job', 'contract', 'headRev', 'saved', 'why'];
const words = await loadWords('en');

it('no case is lost, and none says something that this runner does not know', () => {
  expect(file.length).toBeGreaterThanOrEqual(CASES);
  expect(new Set(file.map((c) => c.name)).size).toBe(file.length);
  expect(file.flatMap((c) => Object.keys(c).filter((key) => !KEYS.includes(key)))).toEqual([]);
  expect([true, false].map((saved) => file.filter((c) => c.saved === saved).length).every((n) => n > 15)).toBe(true);
});

it.each(file)('$name', ({ sent, job: said, headRev, saved, why, ...rest }) => {
  const job = said as unknown as JobInSnapshot;
  const { hiddenFor = {}, formWithout = [], contract } = rest as { hiddenFor?: Partial<Record<string, Role[]>>; formWithout?: string[]; contract?: 'refuses' };
  // What the contract refuses is no Saved either, when it reaches the page all the same.
  expect(JobInSnapshot.safeParse(said).success).toBe(contract !== 'refuses');
  const mine: Mine[] = [];
  // Nothing was sent from here: the page shows the entry of another phone.
  if (sent) {
    const back = 'undo' in sent && sent.undo ? { of: sent.undo.targetJobId, goneRow: sent.undo.goneRowKey } : 'restore' in sent ? { of: String(sent.restore) } : {};
    mine.push({ id: job.id, ...sent, ...back, send: sent.values, formId: 'customer', formVersion: 1, shopId: 's', taken: true, tried: true } as unknown as Mine);
  }
  const form: Form = { ...customer, fields: customer.fields.filter((f) => !formWithout.includes(f.key)).map((f) => ({ ...f, hiddenFor: hiddenFor[f.key] ?? f.hiddenFor })) };
  const store = openNow({
    ...atRest(true, mine, 0), form, link: 'open', shop: true, shopId: 's', phone: { mode: 'cloud', machine: 'aws' },
    page: { ...initial('s'), rights: 1, headRev, needSnapshot: false, live: true, power: 'on' },
  });
  // The answer to a question brought it, and the line looked at it first.
  const answered = (page: Page) => answer(page, { ...job, shopId: 's', rightsVersion: 1 } as JobAnswer, { at: 1, fits: fits(job, told(store.get())) });
  store.set({ page: answered(store.get().page!) });
  const now = store.get();
  expect(!!savedBy(now, job), why).toBe(saved);
  // The form, the list and the copies on the old computer say the same.
  expect(statusOf(now, job.id, words, sccv).key === (job.kind === 'undo' ? 'undone' : 'saved'), why).toBe(saved);
  if (job.state === 'saved') expect(copiesOf(now).length > 0, why).toBe(saved);
});
