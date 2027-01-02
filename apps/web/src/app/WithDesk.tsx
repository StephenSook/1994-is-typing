// The old computer with everything that a person can do to it. The form beside it works without, so this comes after it.
import type { RefObject } from 'react';
import Desk from '../desk/Desk';
import { machineOf } from '../desk/machine';
import type { DeskActs } from '../desk/types';
import type { Layout } from '../desk/useSize';
import type { ThemeKey } from '../look/desktop/themes';
import { unsentWords } from '../phone/left';
import { laterParts } from '../phone/view/useLater';
import { useWords } from '../words/use';
import { isEmpty } from './entry';
import type { Refused } from './preview';
import { boxNow, practising, settled, type NowStore } from './now';
import { sccv } from './programs/sccv';
import type { PhoneModel } from './usePhone';
import { useSounds } from './useSounds';

interface Props {
  store: NowStore; phone: PhoneModel; root: RefObject<HTMLDivElement | null>; layout: Layout; width: number; height: number; under: HTMLElement | null;
  theme: ThemeKey; onTheme: (to: ThemeKey) => void; night: boolean; onNight: (dark: boolean) => void; onSit: (sitting: boolean) => void;
}

export default function WithDesk({ store, phone, ...rest }: Props) {
  const { t } = useWords();
  const sounds = useSounds(store);
  const { now, form, run } = phone;
  const keyboard = now.page?.keyboard;
  const mine = keyboard?.holder === 'person' && keyboard.mine;
  const runs = now.link === 'open' && machineOf(now) === 'on';
  const ready = !practising(now) && runs;
  // As the phone says it: another entry only when nothing of the last one is open. After a refusal the words are still needed.
  const done = phone.job && (phone.sample ? settled(phone.job) : ['saved', 'saved_at', 'undone', 'undone_at'].includes(phone.status!.key));
  /** When the shop says why there is none, that stands where the person asked, and not on the phone. */
  const previewUndo: DeskActs['previewUndo'] = (id, signal, shopId) => run((l) => l.previewUndo(id, signal, shopId).catch((error: Partial<Refused>) => {
    if (signal?.aborted) return undefined;
    if (error.says === 'undoSlow' || error.says === 'undoCannot') return error.says;
    throw error;
  }));
  const act: DeskActs = {
    see: store.see,
    practise: phone.practise,
    forget: { run: () => void phone.forget(), unsent: unsentWords(phone.entries(), t) },
    ...(now.practice === 'open' && { hold: (on: boolean) => void run(async (l) => l.hold?.(on)), download: (file: string) => void run(async (l) => { const found = l.files?.().find(([name]) => name === file); if (found) (await laterParts()).handOver(...found); }) }),
    ...((ready || (runs && now.practice === 'open')) && { cut: (q) => void run((l) => l.cut(q)), lookAgain: (id) => void run((l) => l.lookAgain(id)) }),
    ...(ready && { restore: (q) => void run((l) => l.restore(q)), previewUndo, undo: phone.undo }),
    ...(ready && !mine && { take: () => void run((l) => l.takeKeyboard()) }),
    ...(mine && { give: () => void run(async (l) => l.giveKeyboard()), press: (key) => void run(async (l) => l.press(key)) }),
  };
  return (
    <Desk
      {...rest} now={now} form={form} program={sccv} old={phone.old} boxKey={boxNow(now)?.key} act={act} sound={sounds.on} onSound={sounds.set} play={sounds.play}
      onBell={() => { if (!phone.entry && isEmpty(phone.draft)) phone.useExample(); }} onAnother={done ? phone.another : undefined}
    />
  );
}
