// The parts of the phone that nobody needs before the first tap. They come right after the first screen.
export { PixelText } from '../../desk/PixelText';
export { Answer } from './Answer';
export { Extras } from './Extras';
export { LastJobs } from './LastJobs';
export { SentRow } from './SentRow';
export { exampleFor } from '../../app/example';

// Read the same container query that lays out the heading. A font change
// can resize the heading without resizing the viewport or the form.
export function watchSize(form: HTMLElement, setCompact: (value: boolean) => void) {
  const head = form.querySelector('header')!;
  const read = () => setCompact(getComputedStyle(head).getPropertyValue('--compact') === '1');
  read();
  if (typeof ResizeObserver === 'undefined') return;
  const observer = new ResizeObserver(read);
  observer.observe(form);
  observer.observe(head);
  return () => observer.disconnect();
}
