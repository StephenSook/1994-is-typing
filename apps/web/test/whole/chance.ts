/** Chance that can be played again: the same seed gives the same story. */
export function chance(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const below = (n: number) => Math.floor(next() * n);
  return {
    below,
    /** True so many times out of a hundred. */
    luck: (percent: number) => next() * 100 < percent,
    of: <T>(all: readonly T[]): T => all[below(all.length)]!,
    /** One name out of a list with weights. */
    pick<K extends string>(weights: Readonly<Record<K, number>>): K {
      const all = Object.entries(weights) as [K, number][];
      let at = next() * all.reduce((sum, [, w]) => sum + w, 0);
      for (const [name, weight] of all) if ((at -= weight) < 0) return name;
      return all[0]![0];
    },
    uuid: () => 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => below(16).toString(16)),
  };
}
export type Chance = ReturnType<typeof chance>;
