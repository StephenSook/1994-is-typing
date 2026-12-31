// What a screen reader is told. It speaks the status element when that changes, and nothing around it.
import { fireEvent, screen as page, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { box, job } from '../../src/draft-assets/recorded';
import { ID, mine, openPage } from './open-page';

const foot = () => document.querySelector<HTMLElement>('.ph-foot')!;
const spoken = () => within(foot()).getByRole('status');

it('the reason of a refusal is told once, together with the refusal, in the language of the old program', async () => {
  const { hear } = await openPage({ entries: [mine()] });
  fireEvent.click(document.querySelector<HTMLElement>('.last button')!);
  await hear(job(ID, 'refused', { reason: 'CODIGO JA CADASTRADO' }));
  expect(spoken()).toRead(/^The old program said no.*CODIGO JA CADASTRADO$/);
  const all = page.getAllByText('CODIGO JA CADASTRADO');
  expect(all).toHaveLength(1);
  expect(all[0]!.closest('[lang]')!.getAttribute('lang')).toBe('pt');
});

it('what happens to the example is told as the example', async () => {
  const { hear } = await openPage({ entries: [mine(undefined, { sample: true })] });
  await hear(job(ID, 'waiting'), job(ID, 'typing'), box(ID, 'name', 'started'));
  expect(spoken()).toRead(/^Example\. .*is typing/);
  await hear(job(ID, 'checking'));
  expect(spoken()).toRead(/^Example\. /);
});
