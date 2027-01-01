// The parts of the sheet that go on while the person looks or listens: they have to end in time.
import { act, render, screen as view } from '@testing-library/react';
import type { JobInSnapshot, ReceiptView } from '@1994/contract';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { atRest, type Line, type Now } from '../../src/app/now';
import { customer } from '../../src/app/programs/sccv';
import type { PhoneModel } from '../../src/app/usePhone';
import { Replay } from '../../src/extras/Replay';
import { Sheet } from '../../src/extras/Sheet';
import { Today } from '../../src/extras/Today';
import type { Tape } from '../../src/extras/tape';
import { say } from '../../src/extras/words';
import { en } from '../../src/extras/words/en';
import { initial } from '../../src/phone/page';
import { loadWords } from '../../src/words';
import { WordsContext } from '../../src/words/use';
import { screen } from './old-screen';

vi.mock('../../src/app/now', async (real) => ({ ...(await real<object>()), savedBy: (_: Now, job: JobInSnapshot) => job.receipt }));
vi.mock('../../src/desk/OldGlass', () => ({ OldGlass: () => null }));
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

const words = say('en', en);
const page = await loadWords('en');
const wrapper = ({ children }: { children: ReactNode }) => <WordsContext value={page}>{children}</WordsContext>;
const entry = { id: 'a', kind: 'add' as const, formId: 'customer', formVersion: 1, values: { name: 'Ann' }, send: {}, at: Date.now(), taken: true };
const receipt = (name: string): ReceiptView => ({ jobId: 'a', place: 'cloud', kind: 'add', rev: 2, device: 'Phone', ms: 1, hidden: false, fields: [{ key: 'name', asked: name, found: name }] });
const fields = customer.fields.filter((f) => f.key !== 'code' && f.key !== 'group');
const model = (now: Partial<Now>, job?: JobInSnapshot, more: Partial<PhoneModel> = {}) => ({
  now: { ...atRest(true, [entry], 0), page: initial('shop-one'), shopId: 'shop-one', ...now }, job, entry, fields, form: customer, program: 'program', status: { key: 'saved', title: 'Saved' }, run: vi.fn(async () => undefined), ...more,
}) as unknown as PhoneModel;
const saved = (name: string): JobInSnapshot => ({ id: 'a', kind: 'add', state: 'saved', stateVersion: 4, receipt: receipt(name) });

it('the reading stops when its receipt goes away, also when that happened in another tab', async () => {
  let queue: { text: string }[] = [];
  vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(readonly text: string) {} });
  const list = [{ lang: 'en-US', localService: true, default: true, name: 'v', voiceURI: 'v' }];
  vi.stubGlobal('speechSynthesis', { getVoices: () => list, speak: (one: { text: string }) => void queue.push(one), cancel: () => { queue = []; } });
  HTMLDialogElement.prototype.showModal = function open() { this.open = true; };
  const props = { words, onClose: () => undefined };
  const { rerender } = render(<Sheet {...props} phone={model({}, saved('SAMPLE, ANN'))} />, { wrapper });
  await act(async () => view.getByRole('button', { name: 'Read it aloud' }).click());
  expect(queue.map((one) => one.text)).toEqual(['Name: SAMPLE, ANN.'].map((line) => line.replace('Name', fields[0]!.label)));
  expect(view.getByText('What the file held when this entry was saved.')).toBeTruthy();
  rerender(<Sheet {...props} phone={model({}, { id: 'a', kind: 'add', state: 'undone', stateVersion: 5 })} />);
  expect(queue).toEqual([]);
  expect(view.queryByRole('button', { name: 'Stop' })).toBeNull();
  // It comes back, and nobody asked for the reading again.
  rerender(<Sheet {...props} phone={model({}, saved('SAMPLE, ANN'))} />);
  expect(queue).toEqual([]);
  // Another receipt while it reads: the old words end, and the new ones are read from the beginning.
  await act(async () => view.getByRole('button', { name: 'Read it aloud' }).click());
  rerender(<Sheet {...props} phone={model({}, saved('SAMPLE, BEA'))} />);
  expect(queue.map((one) => one.text)).toEqual([expect.stringContaining('BEA')]);
});

const first = screen('form-open');
const tape: Tape = { jobId: 'a', first, began: Date.now(), whole: false, shots: [0, 100, 200].map((at) => ({ at, rows: new Uint8Array(), cursor: [0, 0], state: 'typing' })) };

it('at its end the replay draws nothing any more, and it gives no time that nobody saw', async () => {
  const frames: FrameRequestCallback[] = [];
  let time = 0;
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }));
  vi.stubGlobal('requestAnimationFrame', (next: FrameRequestCallback) => frames.push(next));
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  vi.spyOn(performance, 'now').mockImplementation(() => time);
  const { container } = render(<Replay phone={model({}, saved('A'))} words={words} tape={tape} />, { wrapper });
  const tick = (ms: number) => act(async () => { time += ms; for (const next of frames.splice(0)) next(time); });
  const slider = () => Number((container.querySelector('input[type=range]') as HTMLInputElement).value);
  await tick(150);
  expect([frames.length, slider() > 0]).toEqual([1, true]);
  await tick(100);
  expect([frames.length, slider()]).toEqual([0, 200]);
  expect(container.textContent).toMatch(/Typed at .+A part of it is missing\./);
  expect(container.textContent).not.toContain('sec');
  expect(view.getByRole('button', { name: 'Play' })).toBeTruthy();
  vi.restoreAllMocks();
});

it('the list asks once for what nobody has answered yet, and says so until the answer is here', async () => {
  const read = vi.fn(async () => true);
  const run = vi.fn(async (work: (line: Line) => unknown) => { await work({ read } as unknown as Line); });
  const phone = model({}, undefined, { run } as unknown as Partial<PhoneModel>);
  const { container, rerender } = render(<Today phone={phone} words={words} />, { wrapper });
  await act(async () => undefined);
  expect(read.mock.calls).toEqual([['a']]);
  const list = container.querySelector('.x-today')!;
  expect(list.textContent).toContain('Nobody knows yet what became of: 1');
  expect(list.textContent).not.toContain('No entry waits.');
  expect(list.textContent).not.toContain('The oldest');
  expect(list.textContent).toContain(words.zone(new Intl.DateTimeFormat().resolvedOptions().timeZone));
  rerender(<Today phone={{ ...phone, now: { ...phone.now, answers: new Map([['a', saved('A')]]) } }} words={words} />);
  expect(list.textContent).toContain('No entry waits.');
  expect(read).toHaveBeenCalledTimes(1);
});
