// The shared table of answers: what does the database say about this entry? The phones answer the same file. See packages/contract/stories/README.md.
import type { JobKind } from '@1994/contract';
import { expect, it } from 'vitest';
import file from '../../../../packages/contract/stories/answers.json';
import { cloudAnswer, NoSuchJob, UnclearAnswer, type Asked } from '../../src/phone/answer';

const cases = file as unknown as { name: string; sent: Asked & { kind: JobKind }; answer: unknown; gives: string; id?: string; why: string }[];

it('no case is lost', () => {
  expect(cases.length).toBeGreaterThanOrEqual(25);
  expect(new Set(cases.map((c) => c.gives))).toEqual(new Set(['job', 'null', 'unclear']));
});

it.each(cases)('$name', ({ sent, answer, gives, id, why }) => {
  const said = () => {
    try { return `job ${cloudAnswer(answer, sent).id}`; } catch (error) {
      if (error instanceof NoSuchJob) return 'null';
      if (error instanceof UnclearAnswer) return 'unclear';
      throw error;
    }
  };
  expect(said(), why).toBe(gives === 'job' ? `job ${id}` : gives);
});
