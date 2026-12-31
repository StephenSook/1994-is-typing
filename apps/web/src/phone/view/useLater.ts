import { useEffect, useState } from 'react';

type Parts = typeof import('./later');
let here: Parts | undefined;

/** Asks for the other parts of the phone at once. A phone that has just lost its line asks again after each tap. */
export function useLater(tap: unknown): Parts | undefined {
  const [parts, setParts] = useState(here);
  useEffect(() => {
    if (!here) void import('./later').then((m) => { here = m; setParts(m); }, () => undefined);
  }, [tap]);
  return parts;
}
