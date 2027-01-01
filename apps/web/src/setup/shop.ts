// Everything that the page knows about one shop, as one thing. A change from one folder to another and "Start again" each put a new one in its
// place. So no answer, screen or late reader of one shop can come to stand beside another. What was said before the first folder stays.
import { useEffect, useRef, useState } from 'react';
import type { Answers, Finding } from '../extras/fit/verdict';
import { MOST } from '../extras/fit/screen';
import type { Examined } from './doctor';
import { sizeOf, type Gone, type Picked, type Taken } from './folder';
import type { Asking, Reader } from './reader';
import type { Owner } from './upload';

export type Problem = 'tooBig' | 'twoFolders' | 'noFiles' | 'cannotRead' | 'noReader' | 'notText' | 'noScreen';
/** What came out of one drop. The files themselves are let go as soon as they are read. */
export type Read<T> = { state: 'none' } | { state: 'reading' } | { state: 'problem'; problem: Problem } | { state: 'read'; name: string; n: number; bytes: number; got: T };
export interface Shop { folder: Read<Examined>; program?: string; answers: Answers; owner: Owner; screen: Read<Finding[]> }

export const nobody = (): Owner => ({ maker: '', country: '', zone: Intl.DateTimeFormat().resolvedOptions().timeZone, drive: '' });
const empty = (folder: Shop['folder'] = { state: 'none' }): Shop => ({ folder, answers: {}, owner: nobody(), screen: { state: 'none' } });

/** The work that still runs for one drop. Stopped work can set nothing any more. */
class Work {
  gone = false;
  asking?: Asking;
  stop() { this.gone = true; this.asking?.stop(); }
}

export function useShop(reader: Reader) {
  const [shop, set] = useState<Shop>(empty);
  const work = useRef<{ folder?: Work; screen?: Work }>({});
  /** A folder was here. So the next one is another one. */
  const had = useRef(false);
  const halt = (...parts: ('folder' | 'screen')[]) => { for (const part of parts) { work.current[part]?.stop(); work.current[part] = undefined; } };
  useEffect(() => () => { halt('folder', 'screen'); }, []);

  const replace = (folder?: Shop['folder']) => { halt('folder', 'screen'); had.current = false; set(empty(folder)); };
  const change = (next: (s: Shop) => Partial<Shop>) => { set((s) => ({ ...s, ...next(s) })); };
  const begin = (part: 'folder' | 'screen') => { const mine = new Work(); work.current[part] = mine; return mine; };

  const chooseFolder = async (get: (gone: Gone) => Promise<Taken>) => {
    if (had.current) replace({ state: 'reading' });
    else { halt('folder'); change(() => ({ folder: { state: 'reading' } })); }
    had.current = true;
    const mine = begin('folder');
    const fail = (problem: Problem) => { if (!mine.gone) { had.current = false; change(() => ({ folder: { state: 'problem', problem } })); } };
    try {
      const files = await get(() => mine.gone);
      if (mine.gone) return;
      if (typeof files === 'string' || !files.length) { fail(typeof files === 'string' ? files : 'noFiles'); return; }
      mine.asking = reader.ask({ folder: files });
      const answer = await mine.asking.answer;
      if (mine.gone) return;
      // Fewer files read than found: then a fault can be in the ones that nobody read.
      if ('examined' in answer && answer.examined.n !== files.length) { fail('cannotRead'); return; }
      if (!('examined' in answer)) { fail('problem' in answer ? answer.problem : 'cannotRead'); return; }
      const name = files[0]!.path.split('/').find(Boolean)!;
      change(() => ({ folder: { state: 'read', name, n: files.length, bytes: sizeOf(files), got: answer.examined } }));
    } catch { fail('cannotRead'); }
  };
  const chooseScreen = async (files: Picked[]) => {
    halt('screen');
    const mine = begin('screen');
    const end = (screen: Shop['screen']) => { if (!mine.gone) change(() => ({ screen })); };
    end({ state: 'reading' });
    const [one] = files;
    if (files.length !== 1 || one!.file.size > MOST.bytes) { end({ state: 'problem', problem: files.length === 1 ? 'notText' : 'noScreen' }); return; }
    mine.asking = reader.ask({ screen: one!.file });
    const answer = await mine.asking.answer;
    end('found' in answer ? { state: 'read', name: one!.path, n: 1, bytes: one!.file.size, got: answer.found } : { state: 'problem', problem: 'problem' in answer ? answer.problem : 'cannotRead' });
  };
  return {
    shop, chooseFolder, chooseScreen,
    startAgain: () => { replace(); },
    takeOut: (part: 'folder' | 'screen') => { halt(part); change(() => (part === 'folder' ? { folder: { state: 'none' }, program: undefined } : { screen: { state: 'none' } })); },
    pick: (program: string) => { change(() => ({ program })); },
    answer: (next: Partial<Answers>) => { change((s) => ({ answers: { ...s.answers, ...next } })); },
    tellOwner: (next: Partial<Owner>) => { change((s) => ({ owner: { ...s.owner, ...next } })); },
  };
}
