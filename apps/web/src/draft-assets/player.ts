// The workshop player. It turns recorded messages of the contract into the state that the page shows.
// Every message goes through the contract's own check first. The product never imports this file.
import { LiveEvent, ReceiptView, type JobInSnapshot, type Power } from '@1994/contract';
import boxStarted from '@1994/contract/recorded/events/box-started.json';
import bytesEvent from '@1994/contract/recorded/events/bytes.json';
import jobChecking from '@1994/contract/recorded/events/job-checking.json';
import jobSaved from '@1994/contract/recorded/events/job-saved.json';
import jobTyping from '@1994/contract/recorded/events/job-typing.json';
import jobWaiting from '@1994/contract/recorded/events/job-waiting.json';
import powerStopped from '@1994/contract/recorded/events/power-stopped.json';
import snapshot from '@1994/contract/recorded/events/snapshot.json';
import { typedSoFar } from '../desk/crossing';
import type { BoxPhase, FileBytes, OldPicture } from '../desk/types';
import { sampleForm, samplePictures, sampleValues } from './sample';

export const MINE = jobTyping.value.id;

export interface Played {
  power: Power;
  picture?: OldPicture;
  jobs: readonly JobInSnapshot[];
  phases: ReadonlyMap<string, BoxPhase>;
  bytes?: FileBytes;
}

export const atRest: Played = { power: 'on', jobs: [], phases: new Map() };

export function apply(state: Played, event: LiveEvent): Played {
  switch (event.t) {
    case 'snapshot': return { ...state, power: event.power, jobs: event.jobs };
    case 'power': return { ...state, power: event.state };
    case 'bytes': return { ...state, bytes: event };
    case 'box': return event.jobId === MINE ? { ...state, phases: new Map(state.phases).set(event.key, event.phase) } : state;
    case 'screen': return { ...state, picture: samplePictures.find((p) => p.event === event)?.picture ?? state.picture };
    case 'job': {
      const { shopId: _shop, fence: _fence, seq: _seq, t: _t, ...job } = event;
      return { ...state, jobs: [...state.jobs.filter((j) => j.id !== event.id), job as JobInSnapshot] };
    }
    default: return state;
  }
}

const parse = (value: object) => LiveEvent.parse(value);
export const screen = (name: string): LiveEvent => {
  const found = samplePictures.find((p) => p.name === name);
  if (!found) throw new Error(`No recorded screen is called ${name}`);
  return found.event;
};
export const box = (key: string, phase: BoxPhase) => parse({ ...boxStarted.value, jobId: MINE, key, phase });
export const waitingAt = (queuePosition: number) => parse({ ...jobWaiting.value, id: MINE, queuePosition });
export const typing = parse({ ...jobTyping.value, id: MINE });
export const checking = parse({ ...jobChecking.value, id: MINE });
export const jobIn = (state: 'refused' | 'unsure' | 'conflict' | 'set_aside') => parse({ ...jobChecking.value, id: MINE, state });
export const powerOff = parse(powerStopped.value);
export const others = parse({ ...snapshot.value, jobs: [{ ...snapshot.value.jobs[0], id: snapshot.value.jobs[1]!.id, queuePosition: undefined, state: 'typing' }] });

/** The recorded receipt, with the five boxes that are on the recorded screens. "found" is what a right save would hold. */
const last = samplePictures.find((p) => p.name === 'question-correct')!.picture;
export const sampleReceipt = ReceiptView.parse({
  ...jobSaved.value.receipt, jobId: MINE,
  fields: sampleForm.fields.map((f) => {
    const typed = sampleValues[f.key as keyof typeof sampleValues];
    const sent = f.box.mask ? typed.replace(/\D/g, '') : typed.toUpperCase();
    return { key: f.key, asked: sent, shown: typedSoFar(last, f.box.at), found: sent };
  }),
});
export const olderReceipt = ReceiptView.parse({ ...snapshot.value.jobs[1]!.receipt, rowsBefore: 21, rowsAfter: 22 });
export const saved = parse({ ...jobSaved.value, id: MINE, receipt: sampleReceipt });
const hex = [...sampleValues.name.toUpperCase()].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');
export const bytes = parse({ ...bytesEvent.value, hex });

/** The whole recorded entry with the pauses of a person who watches. [wait in ms, message] */
export const RUN: readonly (readonly [number, LiveEvent])[] = [
  [0, screen('form-open')], [0, typing], [500, box('name', 'started')],
  ...Array.from({ length: 13 }, (_, i) => [i === 7 ? 190 : 125, screen(`name-key-${String(i + 1).padStart(2, '0')}`)] as const),
  [260, box('name', 'matched')], [60, screen('box-name')],
  ...(['address', 'city', 'phone', 'tax'] as const).flatMap((key) => [
    ...(key === 'phone' ? [[200, screen('box-postcode')], [160, screen('box-state')]] as const : []),
    ...(key === 'tax' ? [[200, screen('box-rg')]] as const : []),
    [220, box(key, 'started')] as const, [520, screen(`box-${key === 'tax' ? 'cic' : key}`)] as const, [420, box(key, 'matched')] as const,
  ]),
  [240, screen('box-birthday')], [240, screen('box-today')], [240, screen('question-correct')], [700, checking], [200, screen('question-again')], [900, bytes], [900, saved],
];
