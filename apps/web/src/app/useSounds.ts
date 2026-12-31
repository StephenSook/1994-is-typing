import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import type { NowStore } from './now';
import type { SoundName } from '../look/sound';
import type { Sounds } from './sounds';

const nobody = () => () => undefined;

/** The sounds of the shop, loaded when the page has nothing better to do. */
export function useSounds(store: NowStore) {
  const [sounds, setSounds] = useState<Sounds>();
  useEffect(() => {
    let gone = false;
    let made: Sounds | undefined;
    void import('./sounds').then(({ openSounds }) => { if (!gone) setSounds(made = openSounds(store)); }).catch(() => undefined); // The page works without them.
    return () => { gone = true; made?.end(); };
  }, [store]);
  const on = useSyncExternalStore(sounds?.subscribe ?? nobody, () => !!sounds && !sounds.now().muted);
  return { on, set: useCallback((to: boolean) => sounds?.mute(!to), [sounds]), play: useCallback((name: SoundName) => sounds?.play(name), [sounds]) };
}
