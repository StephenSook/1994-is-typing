// The states of the workshop page. Each one is a list of recorded messages, or a value a person could have typed.
import type { LiveEvent, Vals } from '@1994/contract';
import type { OldAnswer, StatusKey } from '../phone/view/types';
import { bytes, box, checking, jobIn, others, powerOff, RUN, saved, screen, typing, waitingAt } from './player';
import { sampleValues } from './sample';

export interface State {
  /** Messages that already came. */
  events: readonly LiveEvent[];
  values?: Vals;
  /** Save was tapped. */
  sent?: boolean;
  /** What the phone knows about itself. */
  phone?: { key?: StatusKey; offline?: boolean; waiting?: number };
  startingFor?: number;
  practice?: boolean;
  oldAnswer?: OldAnswer;
}

const done = (...keys: string[]) => keys.map((k) => box(k, 'matched'));
const five = ['name', 'address', 'city', 'phone', 'tax'];
const sent = { values: sampleValues, sent: true } as const;
const open = [screen('form-open')];

export const STATES = {
  empty: { events: [screen('main-menu')] },
  filled: { events: [screen('main-menu')], values: sampleValues },
  letter: { events: [screen('main-menu')], values: { ...sampleValues, name: 'Sample, Mari\u0142a' } },
  pattern: { events: [screen('main-menu')], values: { ...sampleValues, phone: '4045550100' } },
  waiting: { ...sent, events: [screen('main-menu'), others, waitingAt(1)] },
  typing: { ...sent, events: [...open, typing, box('name', 'started'), screen('name-key-10')] },
  'typing-city': { ...sent, events: [...open, typing, ...done('name', 'address'), screen('box-address'), box('city', 'started')] },
  'typing-tax': { ...sent, events: [...open, typing, ...done('name', 'address', 'city', 'phone'), screen('box-rg'), box('tax', 'started')] },
  checking: { ...sent, events: [...open, typing, ...done(...five), screen('question-correct'), checking] },
  saved: { ...sent, events: [...open, typing, ...done(...five), checking, screen('question-again'), bytes, saved] },
  refused: { ...sent, events: [screen('code-typed'), jobIn('refused')], oldAnswer: { words: 'CODIGO JA CADASTRADO', meaning: 'This number is already in the book.' } },
  unsure: { ...sent, events: [...open, ...done(...five), screen('question-again'), jobIn('unsure')] },
  conflict: { ...sent, events: [screen('main-menu'), jobIn('conflict')] },
  'set-aside': { ...sent, events: [screen('main-menu'), jobIn('set_aside')] },
  offline: { ...sent, events: [screen('main-menu')], phone: { key: 'waiting_on_phone', offline: true, waiting: 1 } },
  'offline-form': { events: [screen('main-menu')], values: sampleValues, phone: { offline: true } },
  starting: { events: [], values: { name: sampleValues.name }, startingFor: 17000 },
  'starting-sent': { ...sent, events: [], phone: { key: 'machine_starting' }, startingFor: 23000 },
  practice: { events: [screen('main-menu')], practice: true },
  'practice-saved': { ...sent, events: [...open, ...done(...five), screen('question-again')], phone: { key: 'saved_in_browser' }, practice: true },
  power: { ...sent, events: [...open, typing, ...done('name'), screen('box-name'), powerOff], phone: { key: 'power_cut' } },
} as const satisfies Record<string, State>;

export type StateName = keyof typeof STATES;
export { RUN };
