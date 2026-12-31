import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { JobState } from '@1994/contract';
import { expect, it } from 'vitest';
import { initial, receive } from '../../src/phone/store';
import { proofHtml } from '../../src/proof/build';
import { REPO } from '../../src/proof/numbers';
import { loadPack } from '../../src/words/catalog';
import { format } from '../../src/words/format';
import { phoneWords } from '../../src/words/phone';
import { add, event, snapshot } from '../phone/recorded';

const page = new DOMParser().parseFromString(proofHtml(), 'text/html');
const section = (title: string) => {
  const fold = [...page.querySelectorAll('details.how')].find(d => d.querySelector('summary')?.textContent === title);
  expect(fold, title).toBeDefined();
  expect(fold!.hasAttribute('open')).toBe(false);
  return fold!;
};

it('each failure is a recorded job with the words this phone shows', async () => {
  const table = section('What breaks');
  const rows = [...table.querySelectorAll('tbody tr')];
  expect([...table.querySelectorAll('thead th')].map(h => h.textContent)).toEqual(['What breaks', 'What you see', 'Your entry']);
  expect(rows.map(row => row.getAttribute('data-state')).sort()).toEqual(['conflict', 'dropped', 'refused', 'set_aside', 'unsure']);
  const base = receive(initial(add.shopId), snapshot, 0);
  const phone = phoneWords(format(await loadPack('en')).t);
  for (const row of rows) {
    const state = JobState.parse(row.getAttribute('data-state'));
    const job = event('job-' + state.replace('_', '-'), 'job');
    const actual = phone.status(receive(base, { ...job, seq: 2 }, 1), add.id);
    expect(actual.key).toBe(state);
    expect(row.children).toHaveLength(3);
    expect(row.children[1]!.textContent).toBe(actual.title);
    expect(row.children[2]!.textContent).toMatch(/\w+/);
  }
});

it('keeps the limits in sight and gives the five exclusions and four answers', () => {
  expect(page.querySelector('#h-limits')!.closest('details')).toBeNull();
  const lines = section('Will not work if').querySelectorAll('li');
  expect(lines).toHaveLength(5);
  ['pictures', 'hardware key', 'same files', 'rent', 'letters'].forEach((term, i) => expect(lines[i]!.textContent).toContain(term));
  const questions = section('Four questions').querySelectorAll('dt');
  expect([...questions].map(q => q.textContent)).toEqual(['Is it only an emulator?', 'Is reading safer than typing?', 'Is it remote desktop?', 'Why not rewrite it?']);
  for (const q of questions) expect(q.nextElementSibling?.textContent).toMatch(/\w+/);
});

it('shows who each alternative suits, and every price with its page and the day it was read', () => {
  const ways = section('Other ways to do this');
  expect(ways.querySelectorAll('dt')).toHaveLength(6);
  const prices = JSON.parse(readFileSync(join(REPO, 'docs/proof/prices.json'), 'utf8'));
  expect(Object.keys(prices).sort()).toEqual(['consultant', 'emulator']);
  let rest = ways.textContent!;
  for (const [id, p] of Object.entries<{ price: string; source: string; read: string }>(prices)) {
    const shown = ways.querySelector('[data-price="' + id + '"]')!;
    expect(shown.textContent).toContain(p.price);
    expect(shown.textContent).toContain('read ' + p.read);
    expect(shown.querySelector('a')!.getAttribute('href')).toBe(p.source);
    expect(p.source).toMatch(/^https:/);
    rest = rest.replace(shown.textContent!, '');
  }
  expect(rest).not.toMatch(/[$€]|euros|\d/);
});
