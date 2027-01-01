import { useState } from 'react';
import { useLeft } from '../../app/useClock';
import { answered, still, undoOf, type Undo } from '../undo';
import type { DeskState } from '../types';

/** One entry on its way back: asked, shown, said yes to. Nothing goes without a preview that still counts. */
export function useUndo({ now, act }: DeskState, target: string) {
  const [undo, setUndo] = useState<Undo>({ at: 'rest' });
  const head = now.page?.headRev ?? 0;
  const left = useLeft(undo.at === 'shown' && undo.timed ? Date.parse(undo.preview.endsAt) : undefined);
  const real = still(undo, head, left === 0 ? Infinity : 0);
  if (real !== undo) setUndo(real);
  const { previewUndo, undo: send } = act;
  return {
    undo: real,
    /** The job that takes it back, when there is one. */
    job: undoOf(now, target),
    rest: () => setUndo({ at: 'rest' }),
    ask: previewUndo && (async () => {
      setUndo({ at: 'asking' });
      const preview = await previewUndo(target);
      // The book can have changed while the question was on its way. The next look at the page finds that.
      setUndo(answered(preview, target, preview?.expectedHead ?? 0, Date.now()));
    }),
    yes: send && (async () => {
      if (real.at !== 'shown') return;
      setUndo({ ...real, at: 'sending' });
      await send(real.preview);
      setUndo({ at: 'sent' });
    }),
  };
}
