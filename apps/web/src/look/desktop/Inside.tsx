import type { ReactNode } from 'react';
import type { OldScreenView } from '../crt';
import type { DeskState } from '../../desk/types';
import { FilesWindow } from './FilesWindow';
import { LearnWindow } from './LearnWindow';
import { LineWindow } from './LineWindow';
import { ProgramWindow } from './ProgramWindow';
import { ProofWindow } from './ProofWindow';
import { TrashWindow } from './TrashWindow';
import type { programZoom, WindowId } from './windows';
import { WontWindow } from './WontWindow';

interface Props { id: WindowId; state: DeskState; zoom?: ReturnType<typeof programZoom>; onFull?: (full: boolean) => void; onView?: (view: OldScreenView | null) => void }

/** What is inside each window. A phone shows the same insides on full pages. */
export function Inside({ id, state, zoom, onFull, onView }: Props): ReactNode {
  switch (id) {
    case 'program': return <ProgramWindow state={state} zoom={zoom} onView={onView} />;
    case 'line': return <LineWindow state={state} />;
    case 'files': return <FilesWindow key={state.now.shopId} state={state} />;
    case 'learn': return <LearnWindow form={state.form} old={state.old} />;
    case 'proof': return <ProofWindow state={state} />;
    case 'wont': return <WontWindow />;
    case 'trash': return <TrashWindow onFull={onFull} />;
  }
}
