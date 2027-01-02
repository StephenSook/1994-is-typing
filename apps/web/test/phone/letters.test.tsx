// A letter that the old program does not have: the form offers another one only when this box takes that one.
import type { Form } from '@1994/contract';
import { fireEvent, render, screen as page } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { check } from '../../src/phone/rules';
import { OtherLetter } from '../../src/phone/view/Picks';
import { loadWords } from '../../src/words';
import { WordsContext } from '../../src/words/use';

const words = await loadWords('en');
const forms = Object.entries(import.meta.glob<Form>('../../../../programs/*/form.json', { eager: true, import: 'default' }));
const LETTERS = [...'\u0142\u0141\u00f8\u00d8\u0111\u0110\u00df\u00e6\u00c6\u0153\u0152\u0131\u2019\u2018\u2013\u2014\u00e3\u00e9\u00f1\u00fc\u00c7\u0416'];

it('there are five programs', () => { expect(forms).toHaveLength(5); });

it.each(forms)('%s: every letter that the form offers is taken afterwards', (_, form) => {
  const offered: string[] = [];
  const refused: string[] = [];
  for (const field of form.fields) for (const letter of LETTERS) {
    const wrong = check(field, form.text, `A${letter}B`).problems.find((p) => p.code === 'letter');
    if (wrong?.code !== 'letter') continue;
    const onChange = vi.fn<(value: string) => void>();
    const { unmount } = render(<WordsContext value={words}><OtherLetter field={field} form={form} value={`A${letter}B`} at={wrong.at} letter={wrong.letter} onChange={onChange} /></WordsContext>);
    for (const button of page.getAllByRole('button')) fireEvent.click(button);
    const values = onChange.mock.calls.map(([value]) => value);
    // To leave it out is always there.
    expect(values.at(-1)).toBe('AB');
    offered.push(...values.slice(0, -1));
    refused.push(...values.filter((value) => check(field, form.text, value).problems.some((p) => p.code === 'letter')).map((value) => `${field.key} ${letter} ${value}`));
    unmount();
  }
  expect(refused).toEqual([]);
  expect(offered.length).toBeGreaterThan(0);
});
