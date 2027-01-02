// Puts /learn into the build.
import type { UserConfig } from 'vite';

export const withLearn = <T extends UserConfig>(config: T): T => {
  const rolldownOptions = config.build?.rolldownOptions;
  const input = { ...(rolldownOptions?.input as Record<string, string>), learn: 'learn/index.html' };
  return { ...config, build: { ...config.build, rolldownOptions: { ...rolldownOptions, input } } };
};
