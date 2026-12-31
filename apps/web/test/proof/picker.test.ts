import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { REPO } from '../../src/proof/numbers';

it('starts only for a complete bounded pair and discards a previous answer', async () => {
  const { picker } = await import('../../src/proof/picker');
  const html = readFileSync(join(REPO, 'apps/web/proof/compare.html'), 'utf8');
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const jobs: Worker[] = [];
  picker(doc, () => {
    const worker = { terminate: vi.fn(), postMessage: vi.fn() } as unknown as Worker;
    jobs.push(worker);
    return worker;
  });
  function select(id: string, size: number) {
    const field = doc.querySelector<HTMLInputElement>('#' + id)!;
    Object.defineProperty(field, 'files', { configurable: true, value: [new File([new ArrayBuffer(size)], '<img>.dbf')] });
    field.dispatchEvent(new Event('change'));
  }
  const out = doc.querySelector('output')!;
  select('before', 100);
  expect(jobs).toHaveLength(0);
  select('after', 1024 ** 2 + 1);
  expect(out.textContent).toMatch(/smaller/);
  expect(jobs).toHaveLength(0);
  select('after', 200);
  expect(jobs).toHaveLength(1);
  expect(jobs[0]!.postMessage).toHaveBeenCalledOnce();
  select('after', 300);
  expect(jobs[0]!.terminate).toHaveBeenCalledOnce();
  jobs[0]!.onmessage!(new MessageEvent('message', { data: 'stale result' }));
  expect(out.textContent).not.toContain('stale');
  jobs[1]!.onmessage!(new MessageEvent('message', { data: '<img src=x>' }));
  expect(out.textContent).toBe('<img src=x>');
  expect(out.querySelector('img')).toBeNull();
  expect(jobs[1]!.terminate).toHaveBeenCalledOnce();
});
