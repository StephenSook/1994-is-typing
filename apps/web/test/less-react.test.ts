// The built page has a React without the animation between two pictures of the page. It has to do the same as the whole one in a browser that has no such animation.
import { readdirSync, readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type * as ReactNames from 'react';
import type * as ClientNames from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { lessReact } from '../less-react';

const web = join(import.meta.dirname, '..');
const folder = (name: string, from = web) => dirname(realpathSync(createRequire(join(from, 'x.js')).resolve(`${name}/package.json`)));
const dom = folder('react-dom');
const whole = readFileSync(join(dom, 'cjs/react-dom-client.production.js'), 'utf8');
const less = lessReact(whole);

/** Runs the files of React that the built page has, each time as a new copy. */
function load(client: string) {
  const files: Record<string, string> = {
    'react': readFileSync(join(folder('react'), 'cjs/react.production.js'), 'utf8'),
    'scheduler': readFileSync(join(folder('scheduler', dom), 'cjs/scheduler.production.js'), 'utf8'),
    'react-dom': readFileSync(join(dom, 'cjs/react-dom.production.js'), 'utf8'),
    'client': client,
  };
  const ready: Record<string, object> = {};
  const need = (name: string): object => {
    if (!ready[name]) {
      const module = { exports: {} };
      ready[name] = module.exports;
      new Function('module', 'exports', 'require', files[name]!)(module, module.exports, need);
      ready[name] = module.exports;
    }
    return ready[name];
  };
  return { React: need('react') as typeof ReactNames, client: need('client') as typeof ClientNames, dom: need('react-dom') as { createPortal: (what: ReactNames.ReactNode, where: Element) => ReactNames.ReactNode } };
}
const turn = (ms = 30) => new Promise((done) => { setTimeout(done, ms); });
afterEach(() => document.body.replaceChildren());

/** All that our pages do with React: lists that move, boxes, a part that comes late, one that breaks, a portal, a change that may wait, and the end. */
async function story(client: string): Promise<string[]> {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const { React: R, client: { createRoot }, dom: { createPortal } } = load(client);
  const h = R.createElement;
  const seen: string[] = [];
  const beside = document.body.appendChild(document.createElement('aside'));
  const at = document.body.appendChild(document.createElement('main'));
  const note = (what: string) => seen.push(`${what}: ${at.innerHTML} | ${beside.innerHTML}`);
  class Guard extends R.Component<{ children: ReactNames.ReactNode }> {
    override state = { broke: false };
    static getDerivedStateFromError = () => ({ broke: true });
    override render() { return this.state.broke ? h('i', null, 'broke') : this.props.children; }
  }
  let come = (_: { default: () => ReactNames.ReactNode }) => {};
  const Late = R.lazy(() => new Promise<{ default: () => ReactNames.ReactNode }>((done) => { come = done; }));
  const Breaks = ({ now }: { now: boolean }) => { if (now) throw Error('on purpose'); return h('u', null, 'whole'); };
  let set!: { rows: (rows: string[]) => void; broke: (to: boolean) => void; late: (to: boolean) => void };
  const refs: string[] = [];
  function Page() {
    const [rows, setRows] = R.useState(['a', 'b', 'c']);
    const [broke, setBroke] = R.useState(false);
    const [late, setLate] = R.useState(false);
    const [text, setText] = R.useState('');
    R.useLayoutEffect(() => { refs.push(`layout ${rows.length}`); return () => { refs.push('layout over'); }; }, [rows]);
    R.useEffect(() => { refs.push(`effect ${rows.length}`); set = { rows: setRows, broke: setBroke, late: setLate }; }, [rows]);
    return h(R.Fragment, null,
      h('ul', { className: 'list', style: { color: 'red' } }, rows.map((r) => h('li', { key: r, ref: (el: Element | null) => { refs.push(`${r} ${el ? 'in' : 'out'}`); } }, r))),
      h('input', { value: text, 'aria-label': 'box', onChange: (e: ReactNames.ChangeEvent<HTMLInputElement>) => setText(e.target.value.toUpperCase()) }),
      h('select', { value: 'y', onChange: () => undefined }, h('option', { value: 'x' }), h('option', { value: 'y' })),
      h('svg', { viewBox: '0 0 1 1' }, h('path', { strokeWidth: 2 })),
      h('p', { dangerouslySetInnerHTML: { __html: '<b>still</b>' } }),
      h(Guard, null, h(Breaks, { now: broke })),
      h(R.Suspense, { fallback: h('em', null, 'waits') }, late ? h(Late) : 'not yet'),
      createPortal(h('button', { onClick: () => setRows((was) => [...was].reverse()) }, text || 'turn'), beside));
  }
  const root = createRoot(at);
  root.render(h(R.StrictMode, null, h(Page)));
  await turn(); note('first');
  const box = at.querySelector('input')!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, 'ann');
  box.dispatchEvent(new Event('input', { bubbles: true }));
  await turn(); note(`typed ${box.value}`);
  beside.querySelector('button')!.click();
  await turn(); note('turned');
  set.rows(['c', 'x', 'a']); await turn(); note('moved');
  set.late(true); await turn(); note('waits');
  // A change that may wait goes the way on which React looks for a <ViewTransition>.
  R.startTransition(() => set.rows(['only'])); await turn(); note('later');
  come({ default: () => h('strong', null, 'here') }); await turn(400); note('came');
  set.broke(true); await turn(); note('broke');
  root.unmount(); await turn(); note('over');
  return [...seen, ...refs];
}

it('the smaller React does the same as the whole one with all that our pages do', async () => {
  const [one, two] = [await story(whole), await story(less)];
  expect(two).toEqual(one);
  // The story really went through all of it.
  for (const words of ['typed ANN', '<li>x</li>', 'waits', 'here', 'broke', '<b>still</b>']) expect(one.join('\n')).toContain(words);
  expect(one.filter((line) => line.startsWith('over: ')).join()).toContain('over:  | ');
});

/** Something is typed, and then the parts come that no page of ours uses today: a <ViewTransition> that changes, and a <Fragment> with a ref. */
async function newcomers(client: string) {
  const { React: R, client: { createRoot } } = load(client);
  const h = R.createElement;
  const errors: unknown[] = [];
  const at = document.body.appendChild(document.createElement('main'));
  const ref = R.createRef<unknown>();
  let go!: (step: number) => void;
  function Page() {
    const [step, setStep] = R.useState(0);
    const [own, setOwn] = R.useState('');
    R.useEffect(() => { go = setStep; }, []);
    return h('form', null,
      h('input', { name: 'free', defaultValue: '' }), h('input', { name: 'own', value: own, onChange: (e: ReactNames.ChangeEvent<HTMLInputElement>) => setOwn(e.target.value) }),
      step > 0 && h(R.ViewTransition, null, h('p', { key: step }, `step ${step}`)),
      step > 1 && h(R.Fragment, { ref } as object, h('b', null, 'one'), step > 2 && h('b', null, 'two')));
  }
  const fail = (error: unknown) => { errors.push(error); };
  createRoot(at, { onUncaughtError: fail, onCaughtError: fail, onRecoverableError: fail }).render(h(Page));
  await turn();
  const boxes = [...at.querySelectorAll('input')];
  const type = (box: HTMLInputElement, text: string) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, text); box.dispatchEvent(new Event('input', { bubbles: true })); };
  for (const box of boxes) type(box, `typed in ${box.name}`);
  const seen: string[] = [];
  for (const step of [1, 2, 3, 1, 0, 3]) {
    R.startTransition(() => go(step)); await turn();
    seen.push(`${step}: ${at.innerHTML} ${boxes.map((b) => `${b.isConnected} ${b.value}`).join()} ${ref.current ? 'ref' : ''}`);
  }
  // A box still takes what is typed after all of it.
  type(boxes[1]!, 'more'); await turn();
  seen.push(boxes[1]!.value);
  return { seen, errors };
}

it('a page that uses an animation or a fragment with a ref later loses nothing that was typed: the change is there at once, as in a browser without animations', async () => {
  const [one, two] = [await newcomers(whole), await newcomers(less)];
  expect(two).toEqual(one);
  expect(two.errors).toEqual([]);
  expect(two.seen.at(-2)).toContain('<p>step 3</p><b>one</b><b>two</b></form> true typed in free,true typed in own ref');
  expect(two.seen.at(-1)).toBe('more');
});

it('where the browser has animations, the whole React asks for one and the smaller one does not', async () => {
  const start = vi.fn(() => { throw Error('asked'); });
  Object.assign(document, { startViewTransition: start });
  try {
    await newcomers(whole);
    expect(start).toHaveBeenCalled();
    start.mockClear();
    expect((await newcomers(less)).errors).toEqual([]);
    expect(start).not.toHaveBeenCalled();
  } finally { Reflect.deleteProperty(document, 'startViewTransition'); }
});

it('every line of the smaller React stands where it stood, so the map of the code is right', () => {
  const [a, b] = [whole.split('\n'), less.split('\n')];
  expect(b.length).toBe(a.length);
  const changed = b.filter((line, i) => line !== a[i] && line);
  expect(changed.map((line) => line.slice(0, line.indexOf('(')))).toEqual(['function commitAfterMutationEffectsOnFiber', 'function startViewTransition']);
});

it('another React stops the build, until somebody has looked at it', () => {
  expect(() => lessReact(`${whole}\n`)).toThrow('another React');
});

it('no page of ours uses <ViewTransition>: it would move on the computer of who builds it, and not in the built page', () => {
  const files = readdirSync(join(web, 'src'), { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f));
  expect(files.length).toBeGreaterThan(200);
  const asks = /\bViewTransition\b/;
  expect('<ViewTransition>').toMatch(asks);
  expect(files.filter((f) => asks.test(readFileSync(join(web, 'src', f), 'utf8')))).toEqual([]);
});
