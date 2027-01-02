// React can animate between two pictures of the page (<ViewTransition>). No page of ours does, and the first visit paid for it. So the built page takes
// the road that React itself takes in a browser that has no such animation: the change is there at once, and nothing else is different.
import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';

/** The one file that this was written for, react-dom 19.3.1. With another React the build stops, and somebody has to look again. */
const KNOWN = 'a319b413b7a19ee34422d9a12a8e7afd003c07846716d278ba1a0898e8cb6251';
/** What React does in its `catch`, when `document.startViewTransition` is not there: change the page, then the two steps after it. */
const AT_ONCE = 'function startViewTransition(a, b, c, change, layout, d, rest) { return change(), layout(), rest(), null; }';
/** It only runs in the middle of such an animation, to see what moved. */
const NO_LOOK = 'function commitAfterMutationEffectsOnFiber() {}';

/** `known` = the file that may come in. */
export function lessReact(code: string, known = KNOWN): string {
  if (createHash('sha256').update(code).digest('hex') !== known) throw Error('less-react.ts was written for another React. Look at its two functions again, then write down the new file.');
  let left = code;
  for (const by of [AT_ONCE, NO_LOOK]) {
    const start = left.indexOf(`\n${by.slice(0, by.indexOf('(') + 1)}`) + 1;
    const end = left.indexOf('\n}\n', start) + 2;
    if (start < 1 || end < 2) throw Error(`less-react.ts does not find ${by}`);
    // The lines stay where they are, so the map of the code stays right.
    left = left.slice(0, start) + by + '\n'.repeat(left.slice(start, end).split('\n').length - 1) + left.slice(end);
  }
  return left;
}

export const withLessReact = (): Plugin => ({
  name: 'less-react', apply: 'build', enforce: 'pre',
  transform: { filter: { id: /react-dom-client\.production\.js$/ }, handler: (code) => ({ code: lessReact(code), map: null }) },
});
