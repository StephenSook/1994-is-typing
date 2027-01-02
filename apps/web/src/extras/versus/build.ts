// Puts /by-hand into the build. vite.config.ts wraps its settings in `withVersus`.
import type { UserConfig } from 'vite';

export const withVersus = <T extends UserConfig>(config: T): T => {
  const rolldownOptions = config.build?.rolldownOptions;
  const input = { ...(rolldownOptions?.input as Record<string, string>), versus: 'by-hand/index.html' };
  return { ...config, build: { ...config.build, rolldownOptions: { ...rolldownOptions, input } } };
};
