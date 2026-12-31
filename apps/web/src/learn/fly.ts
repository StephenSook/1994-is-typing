// A word on its way: from the old screen that typed it, to its bytes in the file, to its box on the phone.
// Only for the eye. The file and the form are right without it, and it starts at the moment the place was found.
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const WAY = 900;

export function fly(page: HTMLElement, lane: number | undefined, box: string, word: string) {
  if (calm() || !page.animate) return;
  const find = (where: string) => page.querySelector<HTMLElement>(where);
  const [from, file, to] = [find(`.copy[data-lane="${lane}"] p`), find(`.bytes [data-box="${CSS.escape(box)}"]`), find(`.phone [data-box="${CSS.escape(box)}"] b`)];
  if (!from || !file || !to) return;
  const home = page.getBoundingClientRect();
  const chip = document.createElement('span');
  chip.className = 'chip';
  chip.dir = 'ltr';
  chip.ariaHidden = 'true';
  chip.textContent = word;
  page.append(chip);
  // A long word near the edge of the page stays inside it.
  const most = home.width - chip.offsetWidth - 6;
  const spot = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return `translate(${Math.min(r.left - home.left, most)}px, ${r.top - home.top}px)`; };
  const [a, b, c] = [spot(from), spot(file), spot(to)];
  const run = chip.animate([
    { transform: a, opacity: 0, easing: 'cubic-bezier(.2,.8,.2,1)' },
    { transform: a, opacity: 1, offset: 0.08, easing: 'cubic-bezier(.4,0,.2,1)' },
    { transform: b, opacity: 1, offset: 0.45 },
    { transform: b, opacity: 1, offset: 0.62, easing: 'cubic-bezier(.4,0,.2,1)' },
    { transform: c, opacity: 1, offset: 0.97 },
    { transform: c, opacity: 0 },
  ], { duration: WAY });
  void run.finished.finally(() => { chip.remove(); });
}
