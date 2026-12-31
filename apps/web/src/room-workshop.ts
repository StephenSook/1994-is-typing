// A workshop page for the people who build the room. Nothing links to it.
// room.html#live=now&slow=1&night=1&step=name-key-05&papers=3&view=screen&show=places
//   live   auto, now or never.   slow=1   3D even without a graphics chip.   show=places   an outline around every place.
// In the console: room.set({ night: true }), room.type('A'), room.read(), room.pet(), room.ring(), room.stats()
import { createElement as h, useEffect, useMemo, useState, StrictMode, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import './look/tokens.css';
import sccv from '../test/look/frames/sccv.json';
import { OldScreen, type OldScreenView, type ScreenState } from './look/crt/index.ts';
import { RoomBehind, type Box, type Places, type Room, type RoomEvent, type RoomState } from './look/room/index.ts';

const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const steps: ScreenState[] = sccv.screens.map((s, i) => ({ rows: sccv.rows, cols: sccv.cols, cells: bytes(s.cells), colours: bytes(s.colours), cursor: s.cursor as [number, number], table: sccv.table, frame: i + 1 }));
const byName = (name: string) => steps[Math.max(0, sccv.screens.findIndex((s) => s.step === name))]!;

const wish = Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
document.body.style.margin = '0';
document.body.style.background = '#14120f';

const lay = (b: Box, more: CSSProperties = {}): CSSProperties => ({ position: 'absolute', left: b.x, top: b.y, width: b.width, height: b.height, ...more });
const events: RoomEvent[] = [];
let room: Room | null = null;
let view: OldScreenView | null = null;
const keepRoom = (r: Room | null) => { room = r; };
const keepView = (v: OldScreenView | null) => { view = v; };
const start: Partial<RoomState> = {
  night: wish.night === '1', cut: wish.cut === '1', papers: Number(wish.papers ?? 0),
  power: (wish.power ?? 'on') as 'on', view: (wish.view ?? 'desk') as 'desk', drawer: (wish.drawer ?? 'closed') as 'closed',
  disks: [{ id: 'a', country: 'Brazil', year: '1994' }],
};

function Workshop() {
  const [size, setSize] = useState({ width: innerWidth, height: innerHeight });
  const [state, setState] = useState(start);
  const [typed, setTyped] = useState<{ letter: string; at: number }>();
  const [read, setRead] = useState(0);
  const [light, setLight] = useState(Number(wish.light ?? 0));
  const [step, setStep] = useState(wish.step ?? 'name-key-05');
  const screen = useMemo(() => (step === 'none' ? null : byName(step)), [step]);
  const press = (letter: string) => setTyped((old) => ({ letter, at: (old?.at ?? 0) + 1 }));
  const on = !state.cut && state.power !== 'stopped';

  useEffect(() => {
    const follow = () => setSize({ width: innerWidth, height: innerHeight });
    addEventListener('resize', follow);
    return () => removeEventListener('resize', follow);
  }, []);
  // the letters of the screen load a moment later, so ask its colour again
  useEffect(() => {
    if (wish.light) return;
    const ask = () => setLight(Math.min(1, Math.max(...(view?.light() ?? [0])) / 170));
    const id = setInterval(ask, 400);
    return () => clearInterval(id);
  }, [screen]);
  Object.assign(window, {
    room: {
      set: (s: Partial<RoomState>) => setState((old) => ({ ...old, ...s })),
      type: press,
      read: () => setRead((n) => n + 1),
      step: setStep,
      pet: () => room?.touchCat(),
      ring: () => room?.ring(),
      stats: () => room?.stats(),
      buttons: () => room?.buttons(),
      places: () => room?.places(),
      events,
    },
  });

  const over = (at: Places) => {
    const small = Math.min(1, at.program.step);
    return [
      h('div', { key: 'name', style: lay(at.name, { display: 'grid', alignContent: 'center', color: state.night || state.cut ? '#0d1220' : '#1b2036', fontFamily: 'var(--font-desk)' }) },
        h('h1', { style: { margin: 0, font: 'inherit', fontSize: at.name.height * 0.64, lineHeight: 0.95 } }, '1994 Is Typing'),
        h('p', { style: { margin: 0, fontSize: at.name.height * 0.265, lineHeight: 1.1, whiteSpace: 'nowrap' } }, 'Type on the phone. The old PC types it.')),
      // the old screen has 20 pixels of dark border at every step. Under step 1 it is made at 1 and then shrunk
      h('div', { key: 'glass', style: { position: 'absolute', left: at.program.x - 20 * small, top: at.program.y - 20 * small, transform: `scale(${small})`, transformOrigin: '0 0' } },
        h(OldScreen, { screen, label: 'The old program', lang: 'pt', glass: 'room', zoom: Math.max(1, at.program.step) as 1, power: on ? 'on' : 'off', onView: keepView })),
      h('div', { key: 'tapes', style: lay(at.tapes, { display: 'flex', alignItems: 'center', gap: 6 }) },
        ...(['Sit down', 'Night', 'Sound', 'Power'] as const).map((name) => h('button', {
          key: name, type: 'button', style: { border: 0, height: 24, padding: '0 9px', background: '#1c3759', color: '#f4f7fb', font: "650 14px/24px 'Instrument Sans Variable', sans-serif", letterSpacing: '.05em' },
          onClick: () => setState((s) => (name === 'Sit down' ? { ...s, view: s.view === 'screen' ? 'desk' : 'screen' } : name === 'Night' ? { ...s, night: !s.night } : name === 'Power' ? { ...s, cut: !s.cut } : s)),
        }, name))),
      at.phone && at.twoScreens ? h('div', { key: 'phone', style: lay(at.phone, { borderRadius: at.phone.radius, background: 'var(--phone-ground)', overflow: 'hidden', padding: '40px 20px', boxSizing: 'border-box', font: "450 16px/24px 'Instrument Sans Variable', sans-serif" }) },
        h('b', null, 'Your name'), h('input', { style: { width: '100%', height: 52, boxSizing: 'border-box', marginTop: 8, fontSize: 17 }, onKeyDown: (e: { key: string }) => press(e.key) })) : null,
      ...(wish.show === 'places' ? outlines(at) : []),
    ];
  };

  return h(RoomBehind, {
    ...size, ...state, light, onRoom: keepRoom, children: over, onEvent: (e: RoomEvent) => { events.push(e); }, read,
    ...(typed ? { typed } : {}), live: (wish.live ?? 'auto') as 'auto', evenIfSlow: wish.slow === '1',
  });
}

function outlines(at: Places) {
  const boxes = Object.entries({ ...at, ...at.keys }).filter((e): e is [string, Box] => typeof e[1] === 'object' && e[1] !== null && 'width' in e[1] && !('scale' in e[1]));
  return boxes.map(([name, b]) => h('i', { key: `box ${name}`, title: name, style: lay(b, { boxSizing: 'border-box', outline: '1px solid #f0f', pointerEvents: 'none' }) }));
}

createRoot(document.getElementById('root')!).render(h(StrictMode, null, h(Workshop)));
