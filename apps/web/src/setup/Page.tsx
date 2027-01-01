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
export function Page({ words, draftWord }: { words: Words; draftWord?: string }) {
  const { t, size } = words;
  const [answers, setAnswers] = useState<Answers>({});
  const [owner, setOwner] = useState<Owner>(() => ({ maker: '', country: '', zone: Intl.DateTimeFormat().resolvedOptions().timeZone, drive: '' }));
  const folder = useRead();
  const screen = useRead();
  const found = ({ read }: typeof folder) => (read.state === 'read' ? read.found : undefined);
  const sheet = weigh(answers, found(folder), found(screen));
  const step = uploadStep(answers, owner, folder.read.state === 'read', sheet);

  const answer = (next: Partial<Answers>) => { setAnswers((a) => ({ ...a, ...next })); };
  const tell = ({ read, clear }: typeof folder) => {
    if (read.state === 'none') return null;
    if (read.state === 'reading') return <p>{t('reading')}</p>;
    if (read.state === 'problem') return <p className="problem">{t(read.problem, { limit: size(LIMIT), rows: MOST.rows, cols: MOST.cols })}</p>;
    return <><p>{read.n === 1 ? <bdi>{read.name}</bdi> : t('read', { name: read.name, n: read.n, size: size(read.bytes) })}</p><button type="button" onClick={clear}>{t('remove')}</button></>;
  };
  const needs: Record<Need, string> = { folder: t('folder'), maker: t('maker'), own: t('pOwn'), letters: t('pLetters'), country: t('country'), zone: t('zone'), drive: t('drive'), pcs: t('pPcs') };
  const facts = ([
    ['folder', folder.read.state === 'read' ? folder.read.name : ''], ['maker', owner.maker.trim()], ['country', owner.country && words.country(owner.country)],
    // The browser filled in the zone. It says something only when the person went on.
    ['zone', owner.country && owner.zone.replaceAll('_', ' ')], ['drive', owner.drive && `${owner.drive}:`],
  ] as [Key, string][]).filter(([, value]) => value).map(([key, value]): [string, string] => [t(key), value]);

  return (
    <>
      <header className="top">
        <p><a href="/"><bdi dir="ltr">{brand}</bdi></a></p>
        {draftWord && <p className="draft">{draftWord}</p>}
      </header>
      <main>
        <div className="intro">
          <h1>{t('title')}</h1>
          <p>{t('lead')}</p>
        </div>
        <div className="ask">
          <div className="drops">
            <Drop title={t('folder')} note={t('folderNote', { limit: size(LIMIT) })} choose={t('chooseFolder')} folder
              onFiles={(list) => { const files = picked(list); void folder.start(() => Promise.resolve(files), checkFolder, (all) => ({ folder: all })); }}
              onDrop={(data) => { void folder.start(dropped(data), checkFolder, (all) => ({ folder: all })); }}>{tell(folder)}</Drop>
            <Drop title={t('screen')} note={t('screenNote')} choose={t('chooseScreen')}
              onFiles={(list) => { const files = alone(list); void screen.start(() => Promise.resolve(files), checkScreen, ([one]) => ({ screen: one!.file })); }}
              onDrop={(data) => { const files = alone(data.files); void screen.start(() => Promise.resolve(files), checkScreen, ([one]) => ({ screen: one!.file })); }}>{tell(screen)}</Drop>
          </div>
          <Questions words={words} answers={{ ...answers, screen: answers.screen ?? (found(screen) ? 'letters' : undefined) }} onAnswer={answer} />
        </div>
        <div className="desk"><Sheet sheet={sheet} words={words} facts={step.state === 'stopped' ? facts.slice(0, 1) : facts} reading={false} /></div>
        <OwnerForm words={words} owner={owner} step={step} needs={needs} onChange={(next) => { setOwner((o) => ({ ...o, ...next })); }} />
      </main>
    </>
  );
}
