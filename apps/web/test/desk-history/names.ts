import type { Named } from '../../src/desk/history/asked';

/** What only the newer contract puts into a receipt, by its job. The door of the older one would not let it in, so the store adds it. */
export const names = new Map<string, Partial<Named>>();
