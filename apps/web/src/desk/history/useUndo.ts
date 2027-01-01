import { useEffect, useRef, useState } from 'react';
import { useLeft } from '../../app/useClock';
import { placeOf } from './asked';
import { answered, canUndo, still, undoOf, type Undo } from '../undo';
import type { DeskState } from '../types';

/** One entry on its way back: asked, shown, said yes to. Nothing goes without a preview that still counts. */
export function useUndo({ now, act }: DeskState, target: string) {
  const [undo, setUndo] = useState<Undo>({ at: 'rest' });
  const left = useLeft(undo.at === 'shown' && undo.timed ? Date.parse(undo.preview.endsAt) : undefined);
  const real = still(undo, now, left === 0 ? Infinity : 0);
  if (real !== undo) setUndo(real);
  const { previewUndo, undo: send } = act;
  // The shop can need minutes for its answer. Whoever leaves, says no or goes to another shop does not wait for it any longer.
  const waiting = useRef<AbortController>(undefined);
  const shopId = now.shopId ?? now.page?.shopId;
  const [shop, setShop] = useState(shopId);
  if (shop !== shopId) { setShop(shopId); if (real.at === 'asking') setUndo({ at: 'rest' }); }
  useEffect(() => () => waiting.current?.abort(), [shopId]);
  return {
    undo: real,
    /** The page waits for a new picture of the shop, and a yes waits with it. */
    waits: !placeOf(now),
    /** The job that takes it back, when there is one. */
    job: undoOf(now, target),
    rest: () => { waiting.current?.abort(); setUndo({ at: 'rest' }); },
    ask: previewUndo && (async () => {
      if (!shopId || !placeOf(now) || !canUndo(now, target)) return;
      waiting.current?.abort();
      const { signal } = waiting.current = new AbortController();
      setUndo({ at: 'asking' });
      const preview = await previewUndo(target, signal);
      if (signal.aborted) return;
      // The book can have changed while the question was on its way. The next look at the page finds that.
      setUndo(answered(preview, target, shopId, Date.now()));
    }),
    yes: send && (async () => {
      if (real.at !== 'shown' || !placeOf(now)) return;
      setUndo({ ...real, at: 'sending' });
      await send(real.preview);
      setUndo({ at: 'sent' });
    }),
  };
}
