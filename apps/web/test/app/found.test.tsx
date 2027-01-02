// What a search found belongs to the page that was told of it. After the page let go, no record of that list comes into the form.
import { act, render } from '@testing-library/react';
import { useSyncExternalStore } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { customer, sccv } from '../../src/app/programs/sccv';
import { usePhone, type PhoneModel } from '../../src/app/usePhone';
import { loadWords } from '../../src/words';
import { phone, table } from './real-line';

const words = await loadWords('en');
afterEach(() => { vi.restoreAllMocks(); });

it.each(['stays', 'goes'])('a found record is only opened while the page keeps what it was told: it %s', async (what) => {
  const all = phone({ computer: true });
  const tab = all.open();
  await tab.hear(table([], 1));
  const row = { rev: 1, formId: 'customer', key: '23', rowVersion: 1, hash: 'a'.repeat(64), copy: 'c'.repeat(64), values: { name: 'ANN SAMPLE' } };
  all.others.find_records = async () => [row];
  let model!: PhoneModel;
  function Phone() {
    const now = useSyncExternalStore(tab.now.subscribe, tab.now.get);
    model = usePhone({ store: tab.now, now, session: tab.session, line: async () => tab.line, practise: () => undefined, form: customer, program: sccv, words, forgotten: false, entries: () => tab.session.entries(), forget: async () => undefined });
    return null;
  }
  const view = render(<Phone />);
  await vi.waitFor(() => expect(model.find).toBeTypeOf('function'));
  let found: Awaited<ReturnType<PhoneModel['find']>>;
  await act(async () => { found = await model.find('ann'); });
  expect(found?.rows).toHaveLength(1);
  // A higher number of rights: what this person may see is another thing now.
  if (what === 'goes') await act(async () => { await tab.hear({ ...table([], 1, 2), rightsVersion: 2 } as never); });
  await act(async () => { model.open(row, found!); });
  expect(model.draft.row?.key).toBe(what === 'goes' ? undefined : '23');
  view.unmount();
  tab.line.close();
});
