// Keep one instance for the form. `save` gives the number that the entry on the screen has, and `another` begins a new one.
export function jobNumbers(next: () => string = () => crypto.randomUUID()) {
  let current: string | undefined;
  return { save: () => current ??= next(), another: () => current = next() };
}
