import { act, render, screen as page } from '@testing-library/react';
import { expect, it } from 'vitest';
import { openLine } from '../../../src/app/line';
import { atRest, openNow } from '../../../src/app/now';
import { customer } from '../../../src/app/programs/sccv';
import type { PhoneModel } from '../../../src/app/usePhone';
import { Report } from '../../../src/extras/trick/Trick';
import { say } from '../../../src/extras/trick/words';
import { en, type Key } from '../../../src/extras/trick/words/en';
import type { Report as Told } from '../../../src/local/tricks';
import { openSession } from '../../../src/session';
import { languages, loadWords } from '../../../src/words';
import { WordsContext } from '../../../src/words/use';

const slots = (line: string) => line.match(/\{\w+\}/g)?.sort() ?? [];

it('every language has every line, with the same places for words, and no line promises too much', async () => {
  expect(languages.length).toBe(20);
  for (const line of Object.values(en)) expect(line).not.toMatch(/\b(never|can't|cannot|impossible|always|guarantee\w*|proves?|perfect)\b/i);
  for (const lang of languages.filter((l) => l !== 'en')) {
    const { default: words } = await import(`../../../src/extras/trick/words/${lang}.ts`) as { default: Record<Key, string> };
    expect(Object.keys(words).sort(), lang).toEqual(Object.keys(en).sort());
    for (const key of Object.keys(en) as Key[]) {
      expect(slots(words[key]), `${lang} ${key}`).toEqual(slots(en[key]));
      expect(words[key], `${lang} ${key}`).not.toMatch(/[\u2013\u2014\u201c\u201d]/);
    }
    expect(say(lang, words).draft).toBe(true);
  }
});

async function told(report: Partial<Told>) {
  const now: Told = { id: 'one', trick: 'byte', state: 'ready', ...report };
  const tricks = { arm: () => undefined, get: () => now, subscribe: () => () => undefined };
  const phone = { now: { shopId: 'x' }, entry: { id: 'one' }, form: customer, run: async (work: (line: object) => Promise<unknown>) => work({ tricks }) } as unknown as PhoneModel;
  const words = await loadWords('en');
  await act(async () => { render(<WordsContext value={words}><Report phone={phone} /></WordsContext>); });
  return page.getByRole('region', { name: 'Try to fool it' });
}

it('before the change is made it shows no change and no finding', async () => {
  const slip = await told({});
  expect(slip.textContent).toContain('First the entry is typed.');
  expect(slip.textContent).not.toMatch(/found|Byte|not saved/);
});

it('an attack that got through is told as a fault, and not as something that was found', async () => {
  const slip = await told({ state: 'through', change: { file: 'CVBCLIEN.DBF', at: 10, count: 1, from: 65, to: 66 } });
  expect(slip.textContent).toContain('This got through. The phone says Saved, and that is wrong.');
  expect(slip.textContent).not.toMatch(/check found it|not saved/);
});

it('the line to a shop in the cloud has no way to get at the files', () => {
  const line = openLine({
    addresses: { gate: 'https://gate.test', backend: 'https://data.test', key: 'k' } as never, session: openSession(() => localStorage), now: openNow(atRest(true, [], 0)), form: customer,
    request: () => new Promise(() => undefined), rpc: () => new Promise(() => undefined),
  });
  expect(Object.keys(line)).toContain('cut');
  expect(line).not.toHaveProperty('tricks');
  expect(line).not.toHaveProperty('meddle');
  line.close();
});
