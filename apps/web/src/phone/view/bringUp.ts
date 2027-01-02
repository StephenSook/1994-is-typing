/** Moves only the form. The browser's own scrollIntoView moves the whole page too, and then the old screen above is cut off. */
export function bringUp(form: HTMLElement, row: HTMLElement) {
  const all = form.getBoundingClientRect(), own = row.getBoundingClientRect();
  const scale = all.height / form.offsetHeight || 1;
  if (own.bottom > all.bottom) form.scrollTop += Math.ceil((own.bottom - all.bottom) / scale) + 8;
  else if (own.top < all.top) form.scrollTop += Math.floor((own.top - all.top) / scale) - 8;
}
