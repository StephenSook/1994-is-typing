// A workshop page for the people who build the old screen and its sounds. Nothing links to it.
// crt.html#glass=room&step=name-key-05&zoom=1&lamp=off   The steps are real screens, see test/look/frames.
import { createElement as h, useState, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './look/tokens.css';
import sccv from '../test/look/frames/sccv.json';
import { OldScreen, type OldScreenView, type ScreenState } from './look/crt/index.ts';
import { LETTERS } from './look/crt/letters.ts';
import { Engine } from './look/sound/engine.ts';
import { Sounds } from './look/sound/index.ts';
import { RECIPES, type SoundName } from './look/sound/recipes.ts';

const bytes = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const steps: ScreenState[] = sccv.screens.map((s, i) => ({ rows: sccv.rows, cols: sccv.cols, cells: bytes(s.cells), colours: bytes(s.colours), cursor: s.cursor as [number, number], table: sccv.table, frame: i + 1 }));
const byName = (name: string) => steps[Math.max(0, sccv.screens.findIndex((s) => s.step === name))]!;

/** All letters we can draw, in one screen, by a table made of the font itself. */
function everyLetter(): ScreenState {
  const s: ScreenState = { rows: 25, cols: 80, cells: new Uint8Array(2000).fill(32), colours: new Uint8Array(2000).fill(0x1f), cursor: [99, 0], table: 'cp862', frame: 1 };
  for (let b = 0; b < 256; b++) s.cells[Math.floor(b / 32) * 160 + 85 + (b % 32) * 2] = b;
  return s;
}

const wish = Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
if (wish.lamp) document.documentElement.dataset.lamp = wish.lamp;
if (wish.theme) document.documentElement.dataset.theme = wish.theme;
document.body.style.margin = '0';

interface Look { step: string; power: 'on' | 'off'; age: number }
let view: OldScreenView | null = null;
const keep = (v: OldScreenView | null) => { view = v; };

function Workshop() {
  const [look, setLook] = useState<Look>({ step: wish.step ?? 'question-correct', power: wish.power === 'off' ? 'off' : 'on', age: Number(wish.age ?? 0) });
  Object.assign(window, { look: (l: Partial<Look>) => setLook((old) => ({ ...old, ...l })) });
  const screen = look.step === 'letters' ? { ...everyLetter(), table: wish.table ?? 'cp862' } : look.step === 'none' ? null : byName(look.step);
  const box = wish.box ? wish.box.split(',').map(Number) : null;
  return h('main', { style: { padding: Number(wish.pad ?? 16), background: 'var(--desk)', minHeight: '100vh', boxSizing: 'border-box' } },
    wish.sounds ? h(Listen) : null,
    h(OldScreen, {
      screen, label: 'The old program', lang: 'pt', power: look.power, age: look.age, onView: keep,
      glass: (wish.glass ?? 'window') as 'window', zoom: wish.zoom === '2' ? 2 : 1, heavy: wish.heavy === '1', canCopy: wish.copy === '1',
      follow: wish.follow ? { rows: Number(wish.follow) } : null,
      box: box ? { row: box[0]!, col: box[1]!, length: box[2]! } : null,
    }));
}

/** Plays a small score faster than real time, at full level, and gives it back as 16 bit sound with its loudest point.
 *  score: [name, seconds]. The name 'machine' starts the hum. */
async function renderSound(score: [string, number][], seconds: number, level = 7, seed = 1) {
  const ctx = new OfflineAudioContext(2, Math.ceil(44100 * seconds), 44100);
  let x = seed;
  const engine = new Engine(ctx, () => (x = (x * 16807) % 2147483647) / 2147483647); // the same "chance" each time
  engine.level(level);
  for (const [name, at] of score) {
    if (name === 'machine') engine.machine(true);
    else if (name === 'typed') engine.typed(Array<number>(at).fill(65));
    else engine.play(name as SoundName, at);
  }
  const sound = await ctx.startRendering();
  const [l, r] = [sound.getChannelData(0), sound.getChannelData(1)];
  const out = new Int16Array(l.length * 2);
  let peak = 0;
  for (let i = 0; i < l.length; i++) {
    peak = Math.max(peak, Math.abs(l[i]!), Math.abs(r[i]!));
    out[2 * i] = Math.max(-1, Math.min(1, l[i]!)) * 32767;
    out[2 * i + 1] = Math.max(-1, Math.min(1, r[i]!)) * 32767;
  }
  const raw = new Uint8Array(out.buffer);
  let text = '';
  for (let i = 0; i < raw.length; i += 32768) text += String.fromCharCode(...raw.subarray(i, i + 32768));
  return { peakDb: 20 * Math.log10(peak || 1e-9), rate: 44100, pcm: btoa(text) };
}

const sounds = new Sounds({ phone: false });
/** crt.html#sounds=1 : one button for each sound, to listen with your own ears. */
function Listen() {
  const button = (name: string, run: () => void) => h('button', { key: name, onClick: run, style: { font: 'inherit', padding: '10px 14px' } }, name);
  return h('p', { style: { display: 'flex', flexWrap: 'wrap', gap: 8, font: '16px var(--font-desk)' } },
    ...Object.keys(RECIPES).map((n) => button(n, () => sounds.play(n as SoundName))),
    button('a name, 13 letters', () => { [...'SAMPLE, MARIA'].forEach((c, i) => setTimeout(() => sounds.typed([c.charCodeAt(0)]), i * 90)); }),
    button('hum on', () => sounds.machine(true)), button('hum off', () => sounds.machine(false)),
    button('mute', () => sounds.mute(!sounds.now().muted)), button('level 7', () => sounds.setLevel(7)), button('level 3', () => sounds.setLevel(3)));
}

/** Middle and worst time of a run, in ms. */
const times = (run: (i: number) => void, n: number) => {
  const all = Array.from({ length: n }, (_, i) => { const t = performance.now(); run(i); return performance.now() - t; }).sort((a, b) => a - b);
  return { median: +all[n >> 1]!.toFixed(3), worst: +all.at(-1)!.toFixed(3) };
};

Object.assign(window, {
  letters: LETTERS.letters.length,
  /** What a typed letter and a whole new screen cost, painting and light passes together. */
  measure() {
    const v = view!;
    const typed = Array.from({ length: 13 }, (_, i) => byName(`name-key-${String(i + 1).padStart(2, '0')}`));
    const one = times((i) => { v.show(typed[i % 13]!); v.drawNow(); }, 130);
    const whole = times((i) => { v.show(byName(i % 2 ? 'question-correct' : 'main-menu')); v.drawNow(); }, 60);
    const again = times(() => v.drawNow(), 60);
    // the clock of a browser is coarse, so painting alone is the mean of many
    let [rows, spent] = [0, 0];
    for (let i = 0; i < 200; i++) { v.show(byName(i % 2 ? 'question-correct' : 'main-menu')); v.drawNow(); rows += 25; spent += v.cost.paintMs; }
    return JSON.stringify({ ratio: devicePixelRatio, size: `${v.flat.width}x${v.flat.height}`, oneLetter: one, wholeScreen: whole, sameScreen: again, paintPerRow: +(spent / rows).toFixed(4), glass: document.querySelector<HTMLElement>('.crt')!.dataset.glass });
  },
  renderSound,
  soundNames: Object.keys(RECIPES),
  draws: () => view!.cost.draws,
  /** One still moment of the tube, for example pose('off', 280). */
  pose: (way: 'on' | 'off', ms: number) => view!.drawNow({ way, ms }),
});

createRoot(document.getElementById('root')!).render(h(StrictMode, null, h(Workshop)));
