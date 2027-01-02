// The times that the three apps have in common, in milliseconds. They stand in one file of the contract and nowhere else.
import { firstWait, hereEvery, hideValuesAfter, longestWait, lostAfter, pictureLimit, questionLimit } from '@1994/contract/clocks.json';

/** AWS cuts a socket after 60 silent seconds, and counts each message as somebody being there. */
export const HERE_EVERY = hereEvery * 1000;
/** A line that brings nothing for so long is given up. */
export const LOST_AFTER = lostAfter * 1000;
/** What the shop gave stands on the page for so long after the last sign that this person may see it. */
export const HIDE_AFTER = hideValuesAfter * 1000;
/** A question that gets no answer for so long is over, because the next one about the same entry waits for it. */
export const ANSWER_IN = questionLimit * 1000;
/** A line without its picture for so long is given up. */
export const PICTURE_IN = pictureLimit * 1000;
export const FIRST_WAIT = firstWait * 1000;
export const LONGEST_WAIT = longestWait * 1000;
/** A timer stands still while the computer sleeps, and not every browser says that it slept. A wait that ends something looks at the clock so often, so the page sees the sleep right after the wake. */
export const CLOCK_EVERY = 250;
