import type { Mine } from '../session';

/** Code that comes right after the first screen, for the places that cannot wait for an import. It is there before anybody can take up old words, because the button for that comes with it. */
export const parts: {
  SentRows?: typeof import('../phone/view/SentRows').SentRows;
  twice?: typeof import('./twice');
  /** Hears of an entry that leaves the short list of the last ones. False: it could not be looked after, so it stays. */
  fell?: (entry: Mine) => boolean;
} = {};
