import { useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import { Banner } from './Banner';
import { Keyboard } from './Keyboard';
import { OldScreen } from './OldScreen';
import { placeRoom, type RoomSheet } from './place';
import type { BoxAt, FileBytes, MachineNow, OldPicture } from './types';
import { usePurr } from './Purr';
import { WakeCard } from './WakeCard';
import './room.css';

/** The pictures of the room and where things are on them. */
export interface RoomArt {
  sheet: RoomSheet;
  day: { plate: string; keys: string };
  night: { plate: string; keys: string };
  cat: { asleep: string; awake: string };
  note: string;
}

export interface RoomProps {
  art: RoomArt;
  width: number;
  height: number;
  picture?: OldPicture;
  machine: MachineNow;
  box?: BoxAt;
  boxName?: string;
  bytes?: FileBytes;
  night: boolean;
  sound: boolean;
  asking: boolean;
  onSit: () => void;
  onNight: (on: boolean) => void;
  onSound: (on: boolean) => void;
  onAskPower: (asking: boolean) => void;
  onCutPower?: () => void;
  onPet?: () => void;
  phone: ReactNode;
}

const px = (x: number, y: number, width?: number, height?: number): CSSProperties => ({ left: x, top: y, width, height });

export function Room(p: RoomProps) {
  const { art, machine, picture, night } = p;
  const { sheet } = art;
  const at = useMemo(() => placeRoom(sheet, p.width, p.height), [sheet, p.width, p.height]);
  const [mx, my] = sheet.monitor as [number, number];
  const [gx, gy, gr, gb] = sheet.glass as [number, number, number, number];
  const off = machine.power === 'stopped';
  const starting = machine.power === 'starting';
  const [pet, purr] = usePurr(p.onPet);
  const light = night ? art.night : art.day;

  return (
    <div className="room" data-night={night || undefined}>
      <div className="room-stage" style={{ transform: at.scale === 1 ? undefined : `scale(${at.scale})` }}>
        <div className="room-plate" style={{ ...px(at.left, at.top, sheet.plate[0], sheet.plate[1]), backgroundImage: `url(${light.plate})` }}>
          <div className="room-banner" style={px(mx - 4, my - 86)}><Banner /></div>
          <Keyboard picture={picture} keys={sheet.keys} down={light.keys} area={[mx - 60, my + 600, 920, 230]} />
          <section className="room-glass" aria-label="The old computer" style={px(gx, gy, gr - gx, gb - gy)}>
            <div key={off ? 'off' : 'on'} className={off ? 'old-off' : 'old-on'}>
              <OldScreen picture={picture} box={p.box} boxName={p.boxName} silentFor={machine.silentFor} dark={off}>
                {starting && <WakeCard startingFor={machine.startingFor} steps={machine.steps} />}
              </OldScreen>
            </div>
          </section>
          <i className="room-led" data-on={off ? undefined : starting ? 'wait' : 'on'} style={px(sheet.monitorLed[0]!, sheet.monitorLed[1]!)} />
          {/* The disk light blinks once for each real read of the file. */}
          <i key={p.bytes ? `${p.bytes.at} ${p.bytes.hex}` : 'quiet'} className="room-led" data-on={p.bytes ? 'disk' : undefined} style={px(sheet.diskLed[0]!, sheet.diskLed[1]!)} />
          <img className="room-note" data-fell={off || undefined} src={art.note} alt="A yellow note on the monitor: DO NOT TURN OFF" style={px(mx + 660, my + 260, 200, 220)} />
          <button type="button" className="room-cat" onClick={pet} aria-label={off ? 'The shop cat, awake now' : 'Pet the shop cat, asleep on the warm monitor'} style={px(mx + 300, my - 150, 540, 380)}>
            <img src={off ? art.cat.awake : art.cat.asleep} alt="" width="540" height="380" />
            {purr}
          </button>
          <div className="room-tapes" style={px(gx, gb + 14)}>
            <Tape onClick={p.onSit}>Sit down</Tape>
            <Tape pressed={night} onClick={() => p.onNight(!night)}>Night</Tape>
            <Tape pressed={p.sound} onClick={() => p.onSound(!p.sound)}>Sound</Tape>
            {p.onCutPower && !off && <Tape onClick={() => p.onAskPower(true)}>Power</Tape>}
          </div>
          {p.asking && <PowerQuestion style={px((gx + gr) / 2, (gy + gb) / 2)} onNo={() => p.onAskPower(false)} onYes={() => { p.onAskPower(false); p.onCutPower?.(); }} />}
        </div>
        <div className="slab" style={px(at.phone.left, at.phone.top, at.phone.width, at.phone.height)}>{p.phone}</div>
      </div>
    </div>
  );
}

/** Letters pressed into plastic tape, stuck on by someone who works here. */
function Tape({ children, pressed, onClick }: { children: string; pressed?: boolean; onClick: () => void }) {
  return <button type="button" className="tape" aria-pressed={pressed} onClick={onClick}><span>{children}</span></button>;
}

export function PowerQuestion({ style, onNo, onYes }: { style?: CSSProperties; onNo: () => void; onYes: () => void }) {
  const no = useRef<HTMLButtonElement>(null);
  useEffect(() => { const back = document.activeElement; no.current?.focus(); return () => { if (back instanceof HTMLElement) back.focus(); }; }, []);
  return (
    <div className="ask" role="alertdialog" aria-labelledby="ask-title" aria-describedby="ask-line" style={style} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onNo(); } }}>
      <h2 id="ask-title">Cut the power?</h2>
      <p id="ask-line">The note says not to. Your entry is checked again when it comes back.</p>
      <div><button type="button" ref={no} onClick={onNo}>Leave it on</button><button type="button" onClick={onYes}>Cut it</button></div>
    </div>
  );
}
