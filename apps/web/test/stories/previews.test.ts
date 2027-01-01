// The shared table of previews: what does an answer of preview_undo say? The phones answer the same file. See packages/contract/stories/README.md.
import { expect, it, vi } from 'vitest';
import file from '../../../../packages/contract/stories/previews.json';
import { refusedPreview } from '../../src/phone/answer';
import { backend } from '../../src/phone/backend';

interface Case { name: string; asked: { target_job_id: string; expected_head: number }; answer?: unknown; refused?: { status: number; details: string | null }; gives: string; why: string }
const cases = file as unknown as Case[];

it('no case is lost', () => {
  expect(cases.length).toBeGreaterThanOrEqual(20);
  expect(new Set(cases.map((c) => c.gives))).toEqual(new Set(['making', 'preview', 'unclear', 'cannot', 'again', 'new_head', 'new_preview']));
});

it.each(cases)('$name', async ({ asked, answer, refused, gives, why }) => {
  const id = crypto.randomUUID();
  const rpc = vi.fn(async () => ({ data: answer ?? null, error: refused ? { code: 'PT409', details: refused.details ?? undefined } : null, status: refused?.status ?? 200 }));
  const api = backend({ gate: 'https://gate.invalid', session: { contract: 1, shopId: id, guestCredential: id }, rpc });
  const said = await api.previewUndo(asked.target_job_id, asked.expected_head).then(
    (preview) => (preview ? 'preview' : 'making'),
    (error: { status?: number; details?: unknown }) => (error.status === 409 ? refusedPreview(error.details) : 'unclear'),
  );
  expect(said, why).toBe(gives);
});
