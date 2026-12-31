import type { ReceiptView, Vals } from '@1994/contract';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import './see';
import type { BoxPhase } from '../../src/desk/types';
import { olderReceipt, sampleReceipt } from '../../src/draft-assets/player';
import { sampleForm, sampleValues } from '../../src/draft-assets/sample';
import { fourChecks } from '../../src/phone/view/checks';
import { replaceAt, twinOf } from '../../src/phone/view/letters';
import { PhoneView, type PhoneViewProps } from '../../src/phone/view/PhoneView';
import type { Checked, Status } from '../../src/phone/view/types';
import { say } from '../../src/phone/view/words';

const program = { name: 'SCCV', year: 1994 };
const fine = (value: string, shown = value.toUpperCase()): Checked => ({ send: value, shown, problems: [] });
const checks = Object.fromEntries(sampleForm.fields.map((f) => [f.key, fine(sampleValues[f.key as keyof typeof sampleValues])]));
const status = (key: Status['key'], more: Partial<Status> = {}): Status => ({ key, offline: false, waiting: 0, ...more });
const props = (more: Partial<PhoneViewProps> = {}): PhoneViewProps => ({
  form: sampleForm, program, values: sampleValues, checks, status: status('idle'), sent: false, phases: new Map<string, BoxPhase>(), onChange: vi.fn(), onSave: vi.fn(), ...more,
});
const show = (more: Partial<PhoneViewProps> = {}) => render(<PhoneView {...props(more)} />);

it('has one field for each box of the form, with its own label, and one Save', () => {
  show({ values: {} });
  for (const f of sampleForm.fields) expect(screen.getByLabelText(f.label)).toHold('');
  expect(screen.getAllByRole('button', { name: 'Save' })).toHaveLength(1);
});

it('the whole form works by keyboard only', async () => {
  const onSave = vi.fn();
  function Page() {
    const [values, setValues] = useState<Vals>({});
    return <PhoneView {...props({ values, onSave, onExample: undefined, onChange: (key, value) => setValues((was) => ({ ...was, [key]: value })) })} />;
  }
  render(<Page />);
  const user = userEvent.setup();
  for (const f of sampleForm.fields) {
    await user.tab();
    expect(screen.getByLabelText(f.label)).toHaveKeyboard();
    await user.keyboard('a1');
  }
  await user.keyboard('{Enter}');
  expect(onSave).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText('Address')).toHold('a1');
});

it('capitals_shown_before_save', () => {
  show();
  expect(screen.getByText('1994 only has capitals.')).toBeSeen();
  expect(screen.queryByText('SAMPLE, MARIA')).toBeNull();
});

it('the old pattern is shown before Save', () => {
  show({ values: { ...sampleValues, phone: '4045550100' }, checks: { ...checks, phone: fine('4045550100', '(4045)550-100') } });
  expect(screen.getByText('(4045)550-100')).toBeOnPage();
  expect(screen.getByLabelText('Phone')).toBeExplained('1994 writes (4045)550-100');
});

it('letter_that_cannot_fit_is_shown', async () => {
  const onChange = vi.fn();
  show({ values: { ...sampleValues, name: 'Mari\u0142a' }, checks: { ...checks, name: { send: null, shown: '', problems: [{ code: 'letter', at: 4, letter: '\u0142' }] } }, onChange });
  expect(screen.getByText('1994 has no letter \u0142')).toBeSeen();
  expect(screen.getByLabelText('Name').getAttribute('aria-invalid')).toBe('true');
  await userEvent.click(screen.getByRole('button', { name: 'Use l' }));
  expect(onChange).toHaveBeenCalledWith('name', 'Marila');
  await userEvent.click(screen.getByRole('button', { name: 'Leave it out' }));
  expect(onChange).toHaveBeenLastCalledWith('name', 'Maria');
});

it('offers a twin only for a letter that has one, and never changes text by itself', () => {
  expect(twinOf('\u00e3')).toBe('a');
  expect(twinOf('\u0416')).toBeUndefined();
  expect(replaceAt('a\ud83d\ude00b', 1, '')).toBe('ab');
});

it('shows the box that is being typed: old letters first, then what is still to come', () => {
  const { container } = show({ sent: true, status: status('typing'), phases: new Map([['name', 'started']]), typed: 'SAMPLE, MA' });
  const row = container.querySelector('[data-link="phone"]')!;
  expect(row).toRead('Name');
  expect(row).toRead('SAMPLE, MA');
  expect(row.querySelector('.row-rest')).toRead(/^ria$/);
  expect(container.querySelectorAll('[data-link="phone"]')).toHaveLength(1);
  expect(screen.getByRole('status')).toRead('1994 is typing');
  expect(screen.queryByRole('textbox')).toBeNull();
});

it('a box that 1994 changed says what it holds now', () => {
  show({ sent: true, status: status('typing'), phases: new Map([['name', 'changed']]), typed: 'SAMPLE, M' });
  expect(screen.getByText('1994 changed it to')).toBeSeen();
  expect(screen.queryByLabelText('Typed')).toBeNull();
});

it('Saved is said only for a saved entry', () => {
  const keys: Status['key'][] = ['waiting', 'typing', 'checking', 'refused', 'conflict', 'unsure', 'set_aside', 'waiting_on_phone', 'offline', 'machine_starting', 'power_cut', 'database_asleep', 'line_paused'];
  for (const key of keys) {
    const { container, unmount } = show({ sent: true, status: status(key, { waiting: 1 }) });
    expect(container.textContent, key).not.toMatch(/saved|found in the shop/i);
    unmount();
  }
  expect(say(status('saved_in_browser'), program).title).toBe('Saved in this browser');
});

it('Saved shows one new row, and the four checks behind one tap', async () => {
  show({ sent: true, status: status('saved', { line: { key: 'add', added: 1, unchanged: 22 } }), receipt: sampleReceipt, onAnother: vi.fn() });
  expect(screen.getByRole('status')).toRead("SavedFound in the shop's file. 1 new row. 22 old rows the same.");
  expect(screen.queryByRole('list')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'See the 4 checks' }));
  expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['The old screen shows 5 of 5 right', 'The file holds 5 of 5, byte for byte', '1 new row, 22 old rows the same', 'Opened again, still there']);
});

it('the four checks come from the receipt, so a lost letter or a lost row shows', () => {
  const lost: ReceiptView = { ...sampleReceipt, rowsAfter: 22, fields: sampleReceipt.fields.map((f) => (f.key === 'name' ? { ...f, shown: 'SAMPLE, MARI', found: 'SAMPLE, MARI' } : f)) };
  expect(fourChecks(lost).map((c) => c.ok)).toEqual([false, false, false, true]);
  expect(fourChecks(olderReceipt).every((c) => c.ok)).toBe(true);
  const hides: ReceiptView = { ...sampleReceipt, fields: sampleReceipt.fields.map(({ shown, ...f }) => (f.key === 'name' ? { ...f, notSeenOnScreen: true } : { ...f, shown })) };
  expect(fourChecks(hides)[0]).toMatchObject({ ok: true, words: 'The old screen shows 4 of 4 right, 1 it cannot show' });
});

it('old_refusal_stays_in_its_language', () => {
  show({ sent: true, status: status('refused'), oldAnswer: { words: 'CODIGO JA CADASTRADO', meaning: 'This number is already in the book.' }, onChangeIt: vi.fn() });
  expect(screen.getByText('CODIGO JA CADASTRADO')).toBeOnPage();
  expect(screen.getByText('This number is already in the book.')).toBeSeen();
  expect(screen.getByRole('button', { name: 'Change it' })).toBeSeen();
});

it('offline says how many entries are only on this phone', () => {
  show({ sent: true, status: status('waiting_on_phone', { offline: true, waiting: 1 }) });
  expect(screen.getByRole('status')).toRead('1 waiting on this phone');
});

it('the marked example never blocks the visitor', async () => {
  const onAnother = vi.fn();
  show({ sent: true, sample: true, status: status('typing'), onAnother });
  expect(screen.getByText('Example')).toBeSeen();
  await userEvent.click(screen.getByRole('button', { name: 'Your turn' }));
  expect(onAnother).toHaveBeenCalledTimes(1);
});

it('an empty box is not called a mistake before a tap on Save', () => {
  const empty = { ...checks, name: { send: null, shown: '', problems: [{ code: 'required' as const }] } };
  const { unmount } = show({ values: {}, checks: empty });
  expect(screen.queryByText('Fill in name first.')).toBeNull();
  unmount();
  show({ values: {}, checks: empty, askFor: 'name' });
  expect(screen.getByText('Fill in name first.')).toBeSeen();
  expect(screen.getByLabelText('Name')).toHaveKeyboard();
});
