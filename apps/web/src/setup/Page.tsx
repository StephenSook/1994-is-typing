import { useEffect, useRef, useState } from 'react';
import { Questions } from '../extras/fit/Questions';
import { MOST } from '../extras/fit/screen';
import { Sheet } from '../extras/fit/Sheet';
import { weigh, type Answers, type Finding } from '../extras/fit/verdict';
import { brand } from '../words/brand';
import type { DoctorAsk } from './doctor.worker';
import { Drop } from './Drop';
import { askDoctor, dropped, LIMIT, picked, sizeOf, type Picked, type Taken } from './folder';
import { OwnerForm } from './OwnerForm';
import { uploadStep, type Need, type Owner } from './upload';
import type { Key, Words } from './words';

type Problem = 'tooBig' | 'twoFolders' | 'noFiles' | 'cannotRead' | 'noReader' | 'notText' | 'noScreen';
/** What came out of one drop. The files themselves are let go as soon as they are read. */
type Read = { state: 'none' } | { state: 'reading' } | { state: 'problem'; problem: Problem } | { state: 'read'; name: string; n: number; bytes: number; found: Finding[] };
const NONE: Read = { state: 'none' };

/** One drop at a time: a newer one, or a stop, ends the work on the older one. */
function useRead() {
  const [read, set] = useState<Read>(NONE);
  const turn = useRef(0);
  const stop = useRef<() => void>(undefined);
  const clear = () => { turn.current++; stop.current?.(); set(NONE); };
  useEffect(() => () => { stop.current?.(); }, []);
  const start = async (get: () => Promise<Taken>, check: (files: Picked[]) => Problem | undefined, ask: (files: Picked[]) => DoctorAsk) => {
    clear();
    const mine = turn.current;
    set({ state: 'reading' });
    const end = (next: Read) => { if (mine === turn.current) set(next); };
    try {
      const files = await get();
      if (mine !== turn.current) return;
      const problem = typeof files === 'string' ? files : check(files);
      if (typeof files === 'string' || problem) { end({ state: 'problem', problem: problem! }); return; }
      const doctor = askDoctor(ask(files));
      stop.current = doctor.stop;
      const answer = await doctor.answer;
      const name = files[0]!.path.split('/').find(Boolean)!;
      end('problem' in answer ? { state: 'problem', problem: answer.problem } : { state: 'read', name, n: files.length, bytes: sizeOf(files), found: answer.found });
    } catch { end({ state: 'problem', problem: 'cannotRead' }); }
  };
  return { read, clear, start };
}

const checkFolder = (files: Picked[]): Problem | undefined => (files.length ? undefined : 'noFiles');
const checkScreen = (files: Picked[]): Problem | undefined => (files.length !== 1 ? 'noScreen' : files[0]!.file.size > MOST.bytes ? 'notText' : undefined);
const alone = (list: FileList): Picked[] => (list.length === 1 ? [{ path: list[0]!.name, file: list[0]! }] : []);
/** What the form below the sheet asks for. It is gone when the program is to be left alone. */
const OWNERS: Key[] = ['maker', 'country', 'zone', 'drive'];
const nobody = (): Owner => ({ maker: '', country: '', zone: Intl.DateTimeFormat().resolvedOptions().timeZone, drive: '' });

export function Page({ words, draftWord }: { words: Words; draftWord?: string }) {
  const { t, size } = words;
  const [answers, setAnswers] = useState<Answers>({});
  const [owner, setOwner] = useState<Owner>(nobody);
  const title = useRef<HTMLHeadingElement>(null);
  /** A folder was read since the page was last empty, also one that was taken out again. So what stands here is about that shop. */
  const known = useRef(false);
  const folder = useRead();
  const screen = useRead();
  const found = ({ read }: typeof folder) => (read.state === 'read' ? read.found : undefined);
  const sheet = weigh(answers, found(folder), found(screen));
  const reading = folder.read.state === 'reading' || screen.read.state === 'reading';
  const step = uploadStep(answers, owner, folder.read.state === 'read', sheet, reading);

  const note = () => { if (folder.read.state === 'read' || folder.read.state === 'reading') known.current = true; };
  const empty = () => { known.current = false; folder.clear(); screen.clear(); setAnswers({}); setOwner(nobody()); };
  const again = () => { empty(); title.current?.focus(); };
  const dirty = folder.read.state !== 'none' || screen.read.state !== 'none' || Object.keys(answers).length > 0 || owner.maker !== '' || owner.country !== '' || owner.drive !== '' || owner.zone !== nobody().zone;
  /** Another folder can be another shop, so nothing that was said about the first one may stay. */
  const startFolder = (get: () => Promise<Taken>) => {
    note();
    if (known.current) empty();
    void folder.start(get, checkFolder, (all) => ({ folder: all }));
  };
  const startScreen = (files: Picked[]) => { void screen.start(() => Promise.resolve(files), checkScreen, ([one]) => ({ screen: one!.file })); };

  const answer = (next: Partial<Answers>) => { setAnswers((a) => ({ ...a, ...next })); };
  const tell = ({ read, clear }: typeof folder, remove: Key) => {
    if (read.state === 'none') return null;
    if (read.state === 'reading') return <p>{t('reading')}</p>;
    if (read.state === 'problem') return <p className="problem">{t(read.problem, { limit: size(LIMIT), rows: MOST.rows, cols: MOST.cols })}</p>;
    return <><p>{read.n === 1 ? <bdi>{read.name}</bdi> : t('read', { name: read.name, n: read.n, size: size(read.bytes) })}</p><button type="button" onClick={() => { note(); clear(); }}>{t(remove)}</button></>;
  };
  const needs: Record<Need, string> = { folder: t('folder'), maker: t('maker'), own: t('pOwn'), letters: t('pLetters'), country: t('country'), zone: t('zone'), drive: t('drive'), pcs: t('pPcs') };
  const facts = ([
    ['folder', folder.read.state === 'read' ? folder.read.name : ''],
    ['pOwn', answers.own && t(answers.own)], ['pLetters', answers.letters && (answers.letters === 'other' ? t('other') : words.language(answers.letters))], ['maker', owner.maker.trim()], ['country', owner.country && words.country(owner.country)],
    // The browser filled in the zone. It says something only when the person went on.
    ['zone', owner.country && owner.zone.replaceAll('_', ' ')], ['drive', owner.drive && `${owner.drive}:`],
  ] as [Key, string][]).filter(([key, value]) => value && (step.state !== 'stopped' || !OWNERS.includes(key))).map(([key, value]): [string, string] => [t(key), value]);

  return (
    <>
      <header className="top">
        <p><a href="/"><bdi dir="ltr">{brand}</bdi></a></p>
        {draftWord && <p className="draft">{draftWord}</p>}
      </header>
      <main>
        <div className="intro">
          <h1 ref={title} tabIndex={-1}>{t('title')}</h1>
          <p>{t('lead')}</p>
        </div>
        <div className="ask">
          <div className="drops">
            <Drop title={t('folder')} note={t('folderNote', { limit: size(LIMIT) })} choose={t('chooseFolder')} folder
              onFiles={(list) => { const files = picked(list); startFolder(() => Promise.resolve(files)); }}
              onDrop={(data) => { startFolder(dropped(data)); }}>{tell(folder, 'removeFolder')}</Drop>
            <Drop title={t('screen')} note={t('screenNote')} choose={t('chooseScreen')}
              onFiles={(list) => { startScreen(alone(list)); }}
              onDrop={(data) => { startScreen(alone(data.files)); }}>{tell(screen, 'removeScreen')}</Drop>
          </div>
          <Questions words={words} answers={{ ...answers, screen: answers.screen ?? (found(screen) ? 'letters' : undefined) }} onAnswer={answer} />
        </div>
        <div className="desk"><Sheet sheet={sheet} words={words} facts={facts} reading={reading} onAgain={dirty ? again : undefined} /></div>
        <OwnerForm words={words} owner={owner} step={step} needs={needs} onChange={(next) => { setOwner((o) => ({ ...o, ...next })); }} />
      </main>
    </>
  );
}
