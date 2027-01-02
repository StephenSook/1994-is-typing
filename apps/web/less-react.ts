// React brings parts that no page of ours uses, and the first visit paid for them: 6 KB of it. They go out of the built page here, whole functions only.
// No line of React that runs for us is touched. A part that is missing says so in an error, and never does half of its work.
import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';

/** The one file that this list was written for, react-dom 19.3.1. Each function was followed to all its callers in it. With another React the build stops, and somebody has to look again. */
const KNOWN = 'a319b413b7a19ee34422d9a12a8e7afd003c07846716d278ba1a0898e8cb6251';
export const MISSING = 'This part of React is not in our build: less-react.ts';

/** They only run on a page that a server has drawn before (hydrateRoot). Ours is drawn in the browser. */
const HYDRATION = ['updateDehydratedSuspenseComponent', 'throwOnHydrationMismatch', 'prepareToHydrateHostInstance', 'canHydrateInstance', 'clearHydrationBoundary', 'retryActivityComponentWithoutHydrating'];
/** They only run for a <ViewTransition>. What React calls without one, to look if there is one, stays. */
const TRANSITIONS = [
  'startViewTransition', 'measureViewTransitionHostInstancesRecursive', 'commitAfterMutationEffectsOnFiber', 'restoreViewTransitionName', 'applyViewTransitionToHostInstancesRecursive',
  'restoreViewTransitionOnHostInstances', 'applyViewTransitionName', 'createViewTransitionInstance', 'scheduleViewTransitionEvent', 'ViewTransitionPseudoElement',
];
/** They only run for a <Fragment> with a ref. */
const FRAGMENTS = ['FragmentInstance', 'commitNewChildToFragmentInstance', 'deleteChildFromFragmentInstance'];

/** `known` = the file that may come in. */
export function lessReact(code: string, known = KNOWN): string {
  if (createHash('sha256').update(code).digest('hex') !== known) throw Error('less-react.ts was written for another React. Look at each function of its list again, then write down the new file.');
  let left = code;
  // The lines stay where they are, so the map of the code stays right.
  const cut = (from: string, to: string, by: string) => {
    const start = left.indexOf(from);
    const end = left.indexOf(to, start + from.length);
    if (start < 0 || end < 0) throw Error(`less-react.ts does not find ${from.trim()}`);
    const gone = left.slice(start, end + to.length);
    left = left.slice(0, start) + by + '\n'.repeat(gone.split('\n').length - by.split('\n').length) + left.slice(end + to.length);
  };
  for (const name of [...HYDRATION, ...TRANSITIONS, ...FRAGMENTS]) cut(`\nfunction ${name}(`, '\n}\n', `\nfunction ${name}() { notHere(); }\n`);
  for (const name of ['ViewTransitionPseudoElement', 'FragmentInstance']) while (left.includes(`\n${name}.prototype.`)) cut(`\n${name}.prototype.`, '\n};\n', '\n');
  cut('\nexports.hydrateRoot = function', '\n};\n', '\nexports.hydrateRoot = notHere;\n');
  cut('\n"use strict";', '\n', `\n"use strict"; function notHere() { throw Error(${JSON.stringify(MISSING)}); }\n`);
  return left;
}

export const withLessReact = (): Plugin => ({
  name: 'less-react', apply: 'build', enforce: 'pre',
  transform: { filter: { id: /react-dom-client\.production\.js$/ }, handler: (code) => ({ code: lessReact(code), map: null }) },
});
