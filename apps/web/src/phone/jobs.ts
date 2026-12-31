type Action = 'add_another' | 'keep_mine' | 'undo' | 'restore';

// Keep one instance for the form. Start a new action only on an explicit change of intent.
export function jobNumbers(next: () => string = () => crypto.randomUUID()) {
  let current: string | undefined;
  return {
    save: () => current ??= next(),
    start: (_action: Action) => current = next(),
    retry() {
      if (!current) throw Error('No job to retry');
      return current;
    },
  };
}
