/** How long the phone waits after so many tries that failed. The contract has these numbers for a line and for a question without an answer. */
export const waitAfter = (failures: number) => Math.min(30000, 500 * 2 ** failures);
