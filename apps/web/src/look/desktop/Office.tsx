import type { Form, ReceiptView } from '@1994/contract';
import '@fontsource/jersey-20/400.css';
import { useCallback, useState, type ReactNode } from 'react';
import { OldScreen } from '../../desk/OldScreen';
import { usePurr } from '../../desk/Purr';
import type { BoxAt, FileBytes, LineJob, MachineNow, OldPicture, ShopCopy } from '../../desk/types';
import { WakeCard } from '../../desk/WakeCard';
import { ByteStrip } from './ByteStrip';
import { FilesWindow } from './FilesWindow';
import { LearnWindow } from './LearnWindow';
import { LineWindow } from './LineWindow';
import { whatNow } from './now';
import { PixelPicture } from './PixelPicture';
import { ProofWindow } from './ProofWindow';
import { TrashWindow } from './TrashWindow';
import { Window } from './Window';
import type { useWindows, WindowId } from './windows';
import { WINDOW_IDS, WINDOWS } from './windows';
import { WontWindow } from './WontWindow';
import './office.css';

export interface OfficeState {
  picture?: OldPicture;
  /** The empty form of the old program, for the map in "Learn a program". */
  blank?: OldPicture;
  machine: MachineNow;
  programName: string;
  form: Form;
  box?: BoxAt;
  boxKey?: string;
  jobs: readonly LineJob[];
  copies: readonly ShopCopy[];
  receipt?: ReceiptView;
  bytes?: FileBytes;
  onDownload?: (rev: number) => void;
  onRestore?: (rev: number) => void;
}

/** What is inside each window. The phone layout shows the same insides on full pages. */
export function Inside({ id, state, onFull }: { id: WindowId; state: OfficeState; onFull?: (full: boolean) => void }): ReactNode {
  const { machine, form, box, boxKey, jobs } = state;
  switch (id) {
    case 'program': return (
      <div className="program">
        <div className="program-glass">
          <OldScreen picture={state.picture} box={box} boxName={form.fields.find((f) => f.key === boxKey)?.label} silentFor={machine.silentFor} dark={machine.power === 'stopped'}>
            {machine.power === 'starting' && <WakeCard startingFor={machine.startingFor} steps={machine.steps} />}
          </OldScreen>
        </div>
        <div className="program-foot"><p role="status">{whatNow(machine, jobs, form, boxKey)}</p><ByteStrip bytes={state.bytes} /></div>
      </div>
    );
    case 'line': return <LineWindow jobs={jobs} />;
    case 'files': return <FilesWindow copies={state.copies} onDownload={state.onDownload} onRestore={state.onRestore} />;
    case 'learn': return <LearnWindow form={form} screen={state.blank} program={state.programName} />;
    case 'proof': return <ProofWindow receipt={state.receipt} form={form} />;
    case 'wont': return <WontWindow />;
    case 'trash': return <TrashWindow onFull={onFull} />;
  }
}

interface Props { state: OfficeState; windows: ReturnType<typeof useWindows>; catAwake: boolean; onPet?: () => void }

/** The desk of the old computer: icons, and windows that can be moved, stacked and closed. */
export function Office({ state, windows, catAwake, onPet }: Props) {
  const [full, setFull] = useState(true);
  const [pet, purr] = usePurr(onPet);
  const { stack, front, asked, spotOf, open, close, toFront, move } = windows;
  const shut = useCallback((id: WindowId) => {
    close(id);
    document.querySelector<HTMLElement>(`[data-icon="${id}"]`)?.focus();
  }, [close]);
  return (
    <div className="office">
      <ul className="icons">
        {WINDOW_IDS.map((id) => (
          <li key={id}>
            <button type="button" data-icon={id} aria-pressed={stack.includes(id)} onClick={() => open(id)}>
              <PixelPicture name={id === 'trash' && full ? 'trashFull' : WINDOWS[id].icon} size={3} /><span>{WINDOWS[id].title}</span>
            </button>
          </li>
        ))}
      </ul>
      {/* Kept in one order on the page, so the Tab key does not jump when a window comes to the front. */}
      {WINDOW_IDS.filter((id) => stack.includes(id)).map((id) => (
        <Window
          key={id} id={id} spot={spotOf(id)} order={stack.indexOf(id) + 1} front={front === id} asked={asked?.id === id ? asked : undefined} onFront={toFront} onMove={move} onClose={shut}
          sitter={id === 'program' && <button type="button" className="win-cat" aria-label={catAwake ? 'The shop cat, awake now' : 'Pet the shop cat, asleep on the window'} onClick={pet}><PixelPicture name={catAwake ? 'catAwake' : 'cat'} size={3} />{purr}</button>}
        >
          <Inside id={id} state={state} onFull={setFull} />
        </Window>
      ))}
    </div>
  );
}
