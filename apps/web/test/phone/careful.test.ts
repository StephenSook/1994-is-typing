// @vitest-environment node
// Every button after which something can be typed, put back or given up is a Careful one. This goes through all files of the page and looks.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';
import type { DeskActs } from '../../src/desk/types';
import type { PhoneModel } from '../../src/app/usePhone';
import type { Line } from '../../src/app/now';

type Calls<T> = { [K in keyof T]-?: NonNullable<T[K]> extends (...a: never[]) => unknown ? K : never }[keyof T];
/** What a component can ask for. A new one does not compile here before somebody says which kind it is.
 *  answer = it can lead to typing, putting back or giving up an entry. free = it cannot, or the person has written it just now. */
const KINDS = {
  // the phone
  tryAgain: 'answer', askAgain: 'answer', sendTwice: 'answer', saveTwice: 'answer', note: 'answer', undo: 'answer', throwAway: 'answer', forget: 'answer',
  save: 'free', // the person's own words in the form that stands there
  change: 'free', fill: 'free', useExample: 'free', moveHere: 'free', intoNewShop: 'free', changeIt: 'free', another: 'free', show: 'free', open: 'free', find: 'free', previewUndo: 'free',
  again: 'free', run: 'free', t: 'free', see: 'free', showAll: 'free', wordsAgain: 'free', didNotWork: 'free', entries: 'free', nothingWritten: 'free',
  openAgain: 'free', // it reads the record again and types nothing
  askNow: 'free', // it only asks the shop what it knows of the entry
  intoPractice: 'free', // as practise
  practise: 'free', // with `true` it throws the old book away, and then it is an answer: see below
  // the line
  readAgain: 'free', choose: 'answer', restore: 'answer', cut: 'answer', send: 'answer', ask: 'answer',
  lookAgain: 'answer', // an undo that the shop forgot goes once more
  takeKeyboard: 'free', giveKeyboard: 'free', press: 'free', look: 'free', read: 'free', files: 'free', close: 'free',
  // the desk
  download: 'free', take: 'free', give: 'free',
  hold: 'free', // the old computer in this browser stands still, and goes on
} as const satisfies Record<Calls<PhoneModel> | Calls<Line> | Calls<DeskActs>, 'answer' | 'free'>;
/** A component gets an answer under this name too. */
const ANSWERS = new Set([...Object.entries(KINDS).filter(([, kind]) => kind === 'answer').map(([name]) => name), 'onYes']);
/** These throw the old book away when they are called with something else than false. */
const NEW_BOOK = new Set(['practise', 'intoPractice', 'onStart']);

/** Not a button: here the page makes the calls that the components get, under one of the names above. */
const WIRING = ['app/Visit.tsx {forget}', 'app/WithDesk.tsx phone.forget()', 'app/WithDesk.tsx l.cut(q)', 'app/WithDesk.tsx l.lookAgain(id)', 'app/WithDesk.tsx l.restore(q)', 'app/WithDesk.tsx undo: phone.undo'];

const root = join(import.meta.dirname, '../../src');
const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.tsx')).map((f) => join(root, f));

const isCareful = (name: ts.Node) => /(^|\.)Careful$/.test(name.getText());
/** A helper of the same component that draws nothing but a Careful button. */
function drawsCareful(name: string, from: ts.SourceFile) {
  let yes = false;
  const go = (n: ts.Node) => {
    if (ts.isVariableDeclaration(n) && n.name.getText() === name && n.initializer && ts.isArrowFunction(n.initializer)) {
      const text = n.initializer.getText();
      yes = /<Careful\b/.test(text) && !/<button\b/.test(text);
    }
    ts.forEachChild(n, go);
  };
  go(from);
  return yes;
}
/** Is this place inside of something that only a Careful button runs? */
function isGuarded(node: ts.Node, source: ts.SourceFile): boolean {
  for (let n = node, up = n.parent; up; n = up, up = up.parent) {
    if (ts.isJsxAttribute(up)) {
      const tag = up.parent.parent.tagName;
      if (isCareful(tag)) return up.name.getText() === 'onAnswer';
      // It goes on under a name that is looked for in the other component.
      if (ANSWERS.has(up.name.getText())) return true;
      if (/^on[A-Z]/.test(up.name.getText())) return false;
    }
    if (ts.isCallExpression(up) && up.arguments.some((a) => a === n) && ts.isIdentifier(up.expression) && drawsCareful(up.expression.text, source)) return true;
    // The line above Save says what its button is for. With `what` it is a Careful one.
    if (ts.isObjectLiteralExpression(up) && up.properties.some((p) => p.name?.getText() === 'what')) return true;
  }
  return false;
}
/** All places in a file that do such a thing or hand it on, and whether each of them is guarded. */
function places(name: string, text: string) {
  const source = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: { at: string; guarded: boolean }[] = [];
  const go = (n: ts.Node) => {
    if (ts.isIdentifier(n) && (ANSWERS.has(n.text) || NEW_BOOK.has(n.text))) {
      const whole = ts.isPropertyAccessExpression(n.parent) && n.parent.name === n ? n.parent : n;
      const { parent } = whole;
      const called = ts.isCallExpression(parent) && parent.expression === whole;
      const given = (ts.isCallExpression(parent) && parent.arguments.some((a) => a === whole)) || (ts.isJsxExpression(parent) && ts.isJsxAttribute(parent.parent)) || (ts.isPropertyAssignment(parent) && parent.initializer === whole);
      // onStart={practise}, and a call with false or nothing, throw nothing away.
      // Other things are called send and ask too. Of the line they are always called on something.
      if (['send', 'ask'].includes(n.text) && !(called && whole !== n)) return;
      const does = NEW_BOOK.has(n.text) ? called && parent.arguments.some((a) => a.kind !== ts.SyntaxKind.FalseKeyword) : called || given;
      if (does) found.push({ at: `${name}:${source.getLineAndCharacterOfPosition(n.getStart()).line + 1} ${parent.getText().slice(0, 60)}`, guarded: isGuarded(whole, source) });
    }
    ts.forEachChild(n, go);
  };
  go(source);
  return found;
}

it('every button with such an answer is behind the guard, in all files', () => {
  expect(files.length).toBeGreaterThan(60);
  const all = files.flatMap((f) => places(relative(root, f), readFileSync(f, 'utf8')));
  expect(all.filter((p) => !p.guarded).map((p) => p.at.replace(/:\d+/, ''))).toEqual(WIRING);
  expect(all.length).toBeGreaterThan(15);
});

it.each([
  ['a plain button', '<button onClick={phone.tryAgain}>x</button>'],
  ['a plain button with a function', '<button onClick={() => { close(); phone.undo(asked); }}>x</button>'],
  ['a key', '<div onKeyDown={() => line.choose("last", n)} />'],
  ['a helper that draws a plain button', '(() => { const button = (l, f) => <button onClick={f}>{l}</button>; return button("x", phone.sendTwice); })()'],
  ['another handler of the careful button', '<Careful what="q" onBlur={phone.sendTwice}>x</Careful>'],
  ['the answer of a question in a plain button', '<button onClick={onYes}>x</button>'],
  ['a new book', '<button onClick={() => phone.practise(true)}>x</button>'],
  ['the line above Save', 'note({ act: { label: "x", run: saveTwice } })'],
])('control: %s is found', (_, jsx) => {
  const found = places('x.tsx', `export const X = () => ${jsx};`);
  expect(found.some((p) => !p.guarded)).toBe(true);
});
it.each([
  ['its own button', '<Careful what="q" onAnswer={phone.tryAgain}>x</Careful>'],
  ['a helper that draws one', '(() => { const answer = (l, f) => <Careful what="q" onAnswer={f}>{l}</Careful>; return answer("x", phone.sendTwice); })()'],
  ['a question', '<Question onYes={() => { restore?.(rev); }} />'],
])('control: %s is let through', (_, jsx) => {
  const found = places('x.tsx', `export const X = () => ${jsx};`);
  expect(found.length).toBeGreaterThan(0);
  expect(found.every((p) => p.guarded)).toBe(true);
});
