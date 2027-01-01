// The shared table of receipts: may this device say Saved? The phones answer the same file. See packages/contract/stories/README.md.
import { JobInSnapshot } from '@1994/contract';
import { expect, it } from 'vitest';
import file from '../../../../packages/contract/stories/receipts.json';
import { atRest, openNow, savedBy } from '../../src/app/now';
import { sccv } from '../../src/app/programs/sccv';
import { statusOf } from '../../src/app/usePhone';
import { copiesOf } from '../../src/look/desktop/copies';
import { initial } from '../../src/phone/page';
import type { Mine } from '../../src/session';
import { loadWords } from '../../src/words';

/** A file with fewer cases than it had is not a file that we agree with. */
const CASES = 116;
const KEYS = ['name', 'sent', 'job', 'headRev', 'saved', 'why'];
const words = await loadWords('en');

it('no case is lost, and none says something that this runner does not know', () => {
  expect(file.length).toBeGreaterThanOrEqual(CASES);
  expect(new Set(file.map((c) => c.name)).size).toBe(file.length);
  expect(file.flatMap((c) => Object.keys(c).filter((key) => !KEYS.includes(key)))).toEqual([]);
  expect([true, false].map((saved) => file.filter((c) => c.saved === saved).length).every((n) => n > 15)).toBe(true);
});

it.each(file)('$name', ({ sent, job: said, headRev, saved, why }) => {
  // The contract refuses the receipt of another job or kind. The page does not say Saved over it either.
  const job = said as unknown as JobInSnapshot;
  expect(JobInSnapshot.safeParse(said).success).toBe(!job.receipt || (job.receipt.jobId === job.id && job.receipt.kind === job.kind));
  const undo = 'undo' in sent && sent.undo ? { of: sent.undo.targetJobId, goneRow: sent.undo.goneRowKey } : {};
  const entry = { id: job.id, ...sent, ...undo, send: sent.values, formId: 'customer', formVersion: 1, shopId: 's', taken: true, tried: true } as unknown as Mine;
  const now = openNow({
    ...atRest(true, [entry], 0), link: 'open', shop: true, shopId: 's', phone: { mode: 'cloud', machine: 'aws' },
    page: { ...initial('s'), headRev, needSnapshot: false, power: 'on', jobs: new Map([[job.id, job]]) },
  }).get();
  expect(!!savedBy(now, job), why).toBe(saved);
  // The form, the list and the copies on the old computer say the same.
  expect(statusOf(now, job.id, words, sccv).key === (job.kind === 'undo' ? 'undone' : 'saved'), why).toBe(saved);
  if (job.state === 'saved') expect(copiesOf(now).length > 0, why).toBe(saved);
});
