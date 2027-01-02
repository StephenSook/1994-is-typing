// Which sound belongs to which real thing. Loaded after the first screen, and silent until the first tap.
import { typedBytes } from '../look/crt/state';
import { Sounds, type SoundName } from '../look/sound';
import { machineOf } from '../desk/machine';
import { type Now, type NowStore } from './now';

type Player = Pick<Sounds, 'play' | 'typed' | 'machine'>;
const NO: ReadonlySet<string> = new Set(['refused', 'conflict', 'unsure', 'set_aside']);

/** Plays what changed between two moments. A page that comes back hears nothing about the time it was away. */
export function hear(before: Now, now: Now, to: Player) {
  const [was, is] = [machineOf(before), machineOf(now)];
  if (was !== is) {
    if (is === 'off' && was === 'on') to.play('power-cut');
    else if (is === 'on' && was !== 'none' && before.cut !== undefined) to.play('power-back');
    if (is === 'on' || is === 'off') to.machine(is === 'on');
  }
  const [a, b] = [before.page, now.page];
  if (!a || !b || a === b || a.needSnapshot || b.needSnapshot) return;
  if (b.screen && b.screen !== a.screen) to.typed(typedBytes(a.screen ?? null, b.screen));
  if (b.bytes && b.bytes !== a.bytes) to.play('disk');
  for (const [id, job] of b.jobs) {
    const old = a.jobs.get(id);
    let name: SoundName | undefined;
    if (!old && job.state === 'waiting') name = 'slip';
    else if (old && now.mine.some((m) => m.id === id)) {
      const [known, on] = [a.proofs.get(id), b.proofs.get(id)];
      // It sounds when the first answer proves it. An old entry that is only looked up again says nothing.
      if (typeof on === 'object' && known === undefined) name = job.state === 'saved' ? 'saved' : undefined;
      else if ((on === 'unfit' && known !== 'unfit') || (old.state !== job.state && NO.has(job.state))) name = 'refused';
    }
    if (name) to.play(name);
  }
}

export function openSounds(store: NowStore): Sounds {
  const sounds = new Sounds({ onEnd: () => unsubscribe() });
  let last = store.get();
  const unsubscribe = store.subscribe(() => {
    const now = store.get();
    hear(last, now, sounds);
    last = now;
  });
  return sounds;
}
export type { Sounds };
