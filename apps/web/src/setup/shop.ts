// Everything that the page knows about one shop, as one thing. Each choice of another folder or program, a folder that fails and "Start again" put
// an empty one in its place. So no answer, screen or late reader of one program can come to stand beside another. Only the first folder and the
// first program take nothing, for there was no other one that an answer could belong to.
import { useEffect, useRef, useState } from 'react';
import type { Answers, Finding } from '../extras/fit/verdict';
import { MOST } from '../extras/fit/screen';
import type { Examined } from './doctor';
import { sizeOf, type Gone, type Picked, type Taken } from './folder';
import type { Reader } from './reader';
import type { Sample } from './samples';
import { told } from '../app/tabStore';
import { tellNow, toldBefore } from './kept';
import type { Owner } from './upload';

export type Problem = 'tooBig' | 'twoFolders' | 'noFiles' | 'noSample' | 'cannotRead' | 'noReader' | 'notText' | 'noScreen';
/** What came out of one drop. The files themselves are let go as soon as they are read. `sample`: it is a program of ours and not theirs. */
export type Read<T> = { state: 'none' } | { state: 'reading'; sample?: Sample } | { state: 'problem'; problem: Problem; sample?: Sample } | { state: 'read'; name: string; n: number; bytes: number; got: T; sample?: Sample };
/** `mine`: what the person had before a sample took its place. It comes back when the sample goes. `left`: a folder of theirs was still being read then.
    It is let go, but the answers were given for it and for no other one. */
export interface Shop { folder: Read<Examined>; program?: string; answers: Answers; owner: Owner; screen: Read<Finding[]>; cleared: boolean; mine?: Shop; left?: true }
export const sampleOf = (read: Read<unknown>) => (read.state === 'none' ? undefined : read.sample);

export const nobody = (): Owner => ({ maker: '', country: '', zone: Intl.DateTimeFormat().resolvedOptions().timeZone, drive: '' });
/** `cleared`: something of the person went with the old one, and the page has to say so. */
const empty = (folder: Shop['folder'] = { state: 'none' }, cleared = false): Shop => ({ folder, answers: {}, owner: nobody(), screen: { state: 'none' }, cleared });
/** Did the person answer or show anything beside the folder? */
export function given({ answers, owner, screen }: Shop): boolean {
  const start = nobody();
  return screen.state !== 'none' || Object.keys(answers).length > 0 || (Object.keys(start) as (keyof Owner)[]).some((key) => owner[key] !== start[key]);
}

/** A file that was still being read is let go. */
const still = <T,>(read: Read<T>): Read<T> => (read.state === 'reading' ? { state: 'none' } : read);
const putAway = (s: Shop): Shop => s.mine ?? { ...s, folder: still(s.folder), screen: still(s.screen), cleared: false, ...(s.folder.state === 'reading' && { left: true as const }) };
/** What was said about a sample goes with it. That is told only when nothing of the person's own comes back. */
const back = (s: Shop): Shop => (s.mine ? { ...s.mine, cleared: given(s) && !given(s.mine) } : s);

type Part = 'folder' | 'screen';
/** A folder that the browser never finishes to list is given up after this time. */
export const WALK = 60_000;

export function useShop(reader: Reader) {
  const [shop, set] = useState<Shop>(() => ({ ...empty(), ...toldBefore() }));
  useEffect(() => { tellNow(shop); });
  useEffect(() => { told.drop(); }, []);
  /** Each choice gets the next number. What comes back for a number that is not the last one of its part is dropped. */
  const last = useRef(0);
  const at = useRef<Record<Part, { n: number; stop?: () => void; leave?: () => void }>>({ folder: { n: 0 }, screen: { n: 0 } });
  const begin = (part: Part) => { at.current[part].stop?.(); at.current[part] = { n: ++last.current }; return last.current; };
  useEffect(() => () => { begin('folder'); begin('screen'); }, []);

  const change = (next: Partial<Shop>) => { set((s) => ({ ...s, ...next })); };
  /** Another folder, or none. Everything that was said or shown before belongs to another program. */
  const fresh = (folder?: Shop['folder']) => { begin('screen'); set((s) => ({ ...empty(folder, given(s) || (s.cleared && folder?.state === 'problem')), mine: folder && sampleOf(folder) && s.mine })); return begin('folder'); };

  const chooseFolder = async (get: (gone: Gone) => Promise<Taken>, sample?: Sample) => {
    // A sample is never the person's own shop, so nothing of theirs may stand on its sheet.
    if (sample) { begin('screen'); set((s) => ({ ...empty({ state: 'reading', sample }), mine: putAway(s) })); }
    else if (shop.mine) { begin('screen'); set(back); }
    const own = shop.mine ?? shop;
    const first = own.folder.state === 'none' && !own.left;
    if (first && !sample) change({ folder: { state: 'reading' } });
    const n = first || sample ? begin('folder') : fresh({ state: 'reading' });
    const gone = () => at.current.folder.n !== n;
    const fail = (problem: Problem) => {
      if (gone()) return;
      // A file must not make the worker start again, for that could be seen from outside. So a screen still being read is only left alone.
      at.current.screen.leave?.();
      fresh({ state: 'problem', problem, sample });
    };
    const late = setTimeout(() => { fail('cannotRead'); }, WALK);
    at.current.folder.stop = () => { clearTimeout(late); };
    try {
      const files = await get(gone);
      if (gone()) return;
      clearTimeout(late);
      if (typeof files === 'string' || !files.length) { fail(typeof files === 'string' ? files : 'noFiles'); return; }
      const asking = reader.ask({ folder: files });
      at.current.folder.stop = asking.stop;
      const answer = await asking.answer;
      if (gone()) return;
      // Fewer files read than found: then the lists on the sheet are not whole.
      if (!('examined' in answer) || answer.examined.n !== files.length) { fail('problem' in answer ? answer.problem : 'cannotRead'); return; }
      change({ folder: { state: 'read', name: files[0]!.path.split('/').find(Boolean)!, n: files.filter((f) => !f.cut).length, bytes: sizeOf(files), got: answer.examined, sample } });
    } catch { fail('cannotRead'); } finally { clearTimeout(late); }
  };
  const chooseScreen = async (files: Picked[]) => {
    const n = begin('screen');
    const end = (screen: Shop['screen']) => { if (at.current.screen.n === n) change({ screen }); };
    end({ state: 'reading' });
    const [one] = files;
    const file = one?.file;
    if (!file || files.length !== 1 || file.size > MOST.bytes) { end({ state: 'problem', problem: files.length === 1 ? 'notText' : 'noScreen' }); return; }
    const asking = reader.ask({ screen: file });
    Object.assign(at.current.screen, { stop: asking.stop, leave: asking.leave });
    const answer = await asking.answer;
    end('found' in answer ? { state: 'read', name: one.path, n: 1, bytes: file.size, got: answer.found } : { state: 'problem', problem: 'problem' in answer ? answer.problem : 'cannotRead' });
  };
  return {
    shop, chooseFolder, chooseScreen,
    startAgain: () => { fresh(); change({ cleared: false }); },
    takeOut: (part: Part) => { if (part === 'folder') { if (shop.mine) { begin('screen'); begin('folder'); set(back); } else fresh(); } else { begin('screen'); change({ screen: { state: 'none' } }); } },
    /** Another program is another shop too. Only its folder stays. */
    pick: (program: string) => {
      if (shop.program === undefined) { change({ program }); return; }
      begin('screen');
      set((s) => ({ ...empty(s.folder, given(s)), program, mine: s.mine }));
    },
    answer: (next: Partial<Answers>) => { set((s) => ({ ...s, answers: { ...s.answers, ...next } })); },
    tellOwner: (next: Partial<Owner>) => { set((s) => ({ ...s, owner: { ...s.owner, ...next } })); },
  };
}
