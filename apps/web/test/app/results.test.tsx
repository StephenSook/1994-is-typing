import { render } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { PhoneModel, StatusSaid } from '../../src/app/usePhone';
import { PhoneView, results } from '../../src/phone/view/PhoneView';

vi.mock('../../src/words/use', () => ({ useWords: () => ({ t: (key: string) => key }) }));

const pending = {
  waiting: false, typing: false, checking: false, waiting_on_phone: false, offline: false,
  machine_starting: false, machine_wait: false, database_asleep: false, power_cut: false,
  line_paused: false, keyboard_taken: false, practice: false, old_app: false, refreshing: false, idle: false,
} satisfies Record<Exclude<StatusSaid['key'], typeof results[number]>, false>;

it('reveals each final answer once and no intermediate status', () => {
  const shown = vi.fn();
  const phone = { entry: { id: 'first', values: {} }, fields: [], form: {}, now: { mine: [] }, later: {}, moves: 0 };
  const view = (key: string) => <PhoneView phone={{ ...phone, status: { key, title: key } } as unknown as PhoneModel} onLanguage={() => {}} />;
  const { container, rerender } = render(view('idle'));
  container.querySelector('.answer-say')!.scrollIntoView = shown;
  for (const key of [...Object.keys(pending), ...results]) {
    // A dated answer can arrive first, or follow the same proof on a lost line.
    phone.entry.id = key.endsWith('_at') ? 'dated' : 'first';
    shown.mockClear();
    rerender(view(key));
    expect.soft(shown, key).toHaveBeenCalledTimes(key in pending ? 0 : 1);
    if (key === 'saved' || key === 'undone') {
      rerender(view(key + '_at'));
      expect.soft(shown, key).toHaveBeenCalledTimes(1);
    }
    rerender(view('refreshing'));
    rerender(view(key));
    expect.soft(shown, key).toHaveBeenCalledTimes(key in pending ? 0 : 1);
  }
});

it('a render before the scroll event does not claim the reader movement', () => {
  const phone = { entry: { id: 'a', values: {} }, fields: [], form: {}, now: { mine: [] }, later: {}, moves: 0 };
  const view = (key: string) => <PhoneView phone={{ ...phone, status: { key, title: key } } as unknown as PhoneModel} onLanguage={() => {}} />;
  const { container, rerender } = render(view('waiting'));
  const form = container.querySelector('form')!;
  Object.defineProperty(form, 'scrollHeight', { value: 800 });
  form.scrollTop = 25;
  rerender(view('checking'));
  form.dispatchEvent(new Event('scroll'));
  const reveal = vi.fn();
  container.querySelector('.answer-say')!.scrollIntoView = reveal;
  rerender(view('saved'));
  expect(reveal).not.toHaveBeenCalled();
});
