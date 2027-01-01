import { useRef, useState } from 'react';
import { Questions } from '../extras/fit/Questions';
import { MOST } from '../extras/fit/screen';
import { Sheet, type Fact } from '../extras/fit/Sheet';
import { weigh, type Finding } from '../extras/fit/verdict';
import { brand } from '../words/brand';
import { about } from './doctor';
import { Drop } from './Drop';
import { dropped, LIMIT, picked, type Picked } from './folder';
import { Own } from './Own';
import { OwnerForm } from './OwnerForm';
import { openReader } from './reader';
import { nobody, useShop, type Read } from './shop';
import { uploadStep, type Need } from './upload';
import type { Key, Words } from './words';

const alone = (list: FileList): Picked[] => (list.length === 1 ? [{ path: list[0]!.name, file: list[0]! }] : []);
/** What the form below the sheet asks for. It is gone when the program is to be left alone. */
const OWNERS: Key[] = ['maker', 'country', 'zone', 'drive'];
const FAILED: Finding[] = [{ point: 'screen', when: 'failed' }];

export function Page({ words, draftWord }: { words: Words; draftWord?: string }) {
  const { t, size } = words;
  const [reader] = useState(openReader);
  const { shop, chooseFolder, chooseScreen, startAgain, takeOut, pick, answer, tellOwner } = useShop(reader);
  const { folder, screen, program, answers, owner } = shop;
  const title = useRef<HTMLHeadingElement>(null);

  const programs = folder.state === 'read' ? folder.got.programs : [];
  // A screen that fails is no missing screen. Something was there that we could not read.
  const shown = screen.state === 'read' ? screen.got : screen.state === 'problem' ? FAILED : undefined;
  const sheet = weigh(answers, folder.state === 'read' ? about(folder.got, program) : undefined, shown);
  const reading = folder.state === 'reading' || screen.state === 'reading';
  const step = uploadStep(answers, owner, folder.state === 'read', sheet, reading);

  const again = () => { startAgain(); title.current?.focus(); };
  const start = nobody();
  const dirty = folder.state !== 'none' || screen.state !== 'none' || Object.keys(answers).length > 0 || OWNERS.some((key) => owner[key as keyof typeof owner] !== start[key as keyof typeof start]);
  const tell = (read: Read<unknown>, part: 'folder' | 'screen') => {
    if (read.state === 'none') return null;
    if (read.state === 'reading') return <p>{t('reading')}</p>;
    const remove = <button type="button" onClick={() => { takeOut(part); }}>{t(part === 'folder' ? 'removeFolder' : 'removeScreen')}</button>;
    // A failed screen holds back the answer, so there has to be a way to take it back.
    if (read.state === 'problem') return <><p className="problem">{t(read.problem, { limit: size(LIMIT), rows: MOST.rows, cols: MOST.cols })}</p>{part === 'screen' && remove}</>;
    return <><p>{read.n === 1 ? <bdi className="own">{read.name}</bdi> : <Own text={t('read', { name: read.name, n: read.n, size: size(read.bytes) })} />}</p>{remove}</>;
  };
  const needs: Record<Need, string> = { folder: t('folder'), maker: t('maker'), own: t('pOwn'), letters: t('pLetters'), country: t('country'), zone: t('zone'), drive: t('drive'), pcs: t('pPcs') };
  const all: [key: Key, value: string, own?: true][] = [
    ['folder', folder.state === 'read' ? folder.name : '', true], ['pSystem', (programs.length > 1 && program) || '', true], ['pOwn', answers.own ? t(answers.own) : ''],
    ['pLetters', !answers.letters ? '' : answers.letters === 'other' ? t('other') : words.language(answers.letters)], ['maker', owner.maker.trim(), true], ['country', owner.country && words.country(owner.country)],
    // The browser filled in the zone. It says something only when the person went on.
    ['zone', owner.country && owner.zone.replaceAll('_', ' ')], ['drive', owner.drive && `${owner.drive}:`],
  ];
  const facts = all.filter(([key, value]) => value && (step.state !== 'stopped' || !OWNERS.includes(key))).map(([key, value, own]): Fact => ({ name: t(key), value, own }));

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
              onFiles={(list) => { const files = picked(list); void chooseFolder(() => Promise.resolve(files)); }}
              onDrop={(data) => { void chooseFolder(dropped(data)); }}>{tell(folder, 'folder')}</Drop>
            {programs.length > 1 && <label className="field which">
              <span>{t('qProgram')}</span>
              <select className="own" value={program ?? ''} onChange={(e) => { pick(e.target.value); }}>
                <option value="" disabled>{t('choose')}</option>
                {programs.map(({ path, kind }) => <option key={path} value={path}>{kind === 'windows' ? t('onWindows', { what: path }) : path}</option>)}
              </select>
            </label>}
            <Drop title={t('screen')} note={t('screenNote')} choose={t('chooseScreen')}
              onFiles={(list) => { void chooseScreen(alone(list)); }} onDrop={(data) => { void chooseScreen(alone(data.files)); }}>{tell(screen, 'screen')}</Drop>
          </div>
          <Questions words={words} answers={{ ...answers, screen: answers.screen ?? (screen.state === 'read' ? 'letters' : undefined) }} onAnswer={answer} />
        </div>
        <div className="desk"><Sheet sheet={sheet} words={words} facts={facts} reading={reading} onAgain={dirty ? again : undefined} /></div>
        <OwnerForm words={words} owner={owner} step={step} needs={needs} onChange={tellOwner} />
      </main>
    </>
  );
}
