// The shared table of previews: what does an answer of preview_undo say? The phones answer the same file. See packages/contract/stories/README.md.
import { expect, it, vi } from 'vitest';
import file from '../../../../packages/contract/stories/previews.json';
import type { Form, ReceiptView } from '@1994/contract';
import { refusedPreview } from '../../src/phone/answer';
import { backend } from '../../src/phone/backend';
import { previewFits } from '../../src/phone/match';

const forms = import.meta.glob<Form>('../../../../programs/*/form.json', { eager: true, import: 'default' });
type Of = Pick<ReceiptView, 'file' | 'changedRowKey' | 'fields'>;
interface Case { name: string; program?: string; asked: { target_job_id: string; expected_head: number }; of: Omit<Of, 'fields'> & Partial<Of>; answer?: unknown; refused?: { status: number; details: string | null }; gives: string; why: string }
const cases = file as unknown as Case[];

it('no case is lost', () => {
  expect(cases.length).toBeGreaterThanOrEqual(31);
  expect(new Set(cases.map((c) => c.gives))).toEqual(new Set(['making', 'preview', 'unclear', 'cannot', 'again', 'new_head', 'new_preview']));
});

it.each(cases)('$name', async ({ program = 'sccv', asked, of, answer, refused, gives, why }) => {
  const id = crypto.randomUUID();
  const rpc = vi.fn(async () => ({ data: answer ?? null, error: refused ? { code: 'PT409', details: refused.details ?? undefined } : null, status: refused?.status ?? 200 }));
  const api = backend({ gate: 'https://gate.invalid', session: { contract: 1, shopId: id, guestCredential: id }, rpc });
  const said = await api.previewUndo(asked.target_job_id, asked.expected_head).then(
    (preview) => (preview ? (previewFits(preview, { fields: [], ...of }, forms[`../../../../programs/${program}/form.json`]) ? 'preview' : 'unclear') : 'making'),
    (error: { status?: number; details?: unknown }) => (error.status === 409 ? refusedPreview(error.details) : 'unclear'),
  );
  expect(said, why).toBe(gives);
});
