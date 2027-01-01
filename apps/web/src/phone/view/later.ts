// The parts of the phone that nobody needs before the first tap. They come right after the first screen.
export { PixelText } from '../../desk/PixelText';
export { Answer } from './Answer';
export { Extras } from './Extras';
export { LastJobs } from './LastJobs';
export { SentRow } from './SentRow';
export { exampleFor } from '../../app/example';

/** Moves only the form. The browser's own scrollIntoView moves the whole page too, and then the old screen above is cut off. */
export function bringUp(form: HTMLElement, row: HTMLElement) {
  const [all, own, foot] = [form, row, form.querySelector('.ph-foot')!].map((el) => el.getBoundingClientRect()) as [DOMRect, DOMRect, DOMRect];
  // In the room the form is drawn larger or smaller than it is. The scroll counts in its own pixels.
  const scale = all.height / form.offsetHeight || 1;
  const [below, above] = [own.bottom - Math.min(foot.top, all.bottom), own.top - all.top];
  if (below > 0) form.scrollTop += Math.ceil(below / scale) + 8;
  else if (above < 0) form.scrollTop += Math.floor(above / scale) - 8;
}
