// A worker that a test answers for, whenever the test wants.
import type { Finding } from '../../src/extras/fit/verdict';

export interface Asked { kind: 'folder' | 'screen'; name: string; answer: (a: object) => void }
type Sent = { ask?: { folder?: { path: string }[]; screen?: File }; id?: number; stop?: number; folder?: { path: string }[]; screen?: File };
export const fake = { made: 0, asked: [] as Asked[], stopped: [] as number[] };
export class FakeWorker {
  onmessage?: (e: { data: object }) => void;
  constructor() { fake.made++; }
  terminate() { this.onmessage = undefined; }
  postMessage(sent: Sent) {
    if (sent.stop !== undefined) { fake.stopped.push(sent.stop); return; }
    const ask = sent.ask ?? sent;
    fake.asked.push({ kind: ask.screen ? 'screen' : 'folder', name: ask.screen?.name ?? ask.folder![0]!.path, answer: (a) => this.onmessage?.({ data: { id: sent.id, ...a } }) });
  }
}
export const start = () => { Object.assign(fake, { made: 0, asked: [], stopped: [] }); };
/** The folder holds one program with these findings. */
export const folderWith = (found: Finding[]) => ({ found, examined: { programs: [{ path: 'A.EXE', kind: 'dos', found }], rest: [] } });
export const whole: Finding[] = [{ point: 'files', when: 'dbase', values: { n: 2 } }, { point: 'system', when: 'dos', values: { what: 'A.EXE' } }, { point: 'memory', when: 'fits', values: { what: 'A.EXE', n: 1, of: 2 } }];
