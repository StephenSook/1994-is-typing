// A worker that a test answers for, whenever the test wants.
import type { Finding } from '../../src/extras/fit/verdict';

export interface Asked { kind: 'folder' | 'screen'; name: string; answer: (a: object) => void; die: () => void }
type Sent = { ask?: { folder?: { path: string }[]; screen?: File }; id?: number; folder?: { path: string }[]; screen?: File };
export const fake = { made: 0, ended: 0, asked: [] as Asked[] };
export class FakeWorker {
  onmessage?: (e: { data: object }) => void;
  onerror?: () => void;
  constructor() { fake.made++; }
  /** Its late words still come, for a browser may have them on the way already. */
  terminate() { fake.ended++; }
  postMessage(sent: Sent) {
    const ask = sent.ask ?? sent;
    fake.asked.push({ kind: ask.screen ? 'screen' : 'folder', name: ask.screen?.name ?? ask.folder![0]!.path, answer: (a) => this.onmessage?.({ data: { id: sent.id, ...a } }), die: () => this.onerror?.() });
  }
}
export const start = () => { Object.assign(fake, { made: 0, ended: 0, asked: [] }); };
/** The folder holds one program with these findings. */
export const folderWith = (found: Finding[]) => ({ found, examined: { n: 1, programs: [{ path: 'A.EXE', kind: 'dos', found }], rest: [] } });
export const whole: Finding[] = [{ point: 'files', when: 'opened', values: { what: 'A.DBF' } }, { point: 'system', when: 'dos', values: { what: 'A.EXE' } }, { point: 'memory', when: 'fits', values: { what: 'A.EXE', n: 1, of: 2 } }];
