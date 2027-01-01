import { FIRST_WAIT, LONGEST_WAIT } from './clocks';

/** How long the phone waits after so many tries that failed, for a line and for a question without an answer. */
export const waitAfter = (failures: number) => Math.min(LONGEST_WAIT, FIRST_WAIT * 2 ** failures);
