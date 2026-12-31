// Puts /setup into the build. vite.config.ts wraps its settings in `withSetup`.
import type { UserConfig } from 'vite';

export const withSetup = <T extends UserConfig>(config: T): T => {
  const rolldownOptions = config.build?.rolldownOptions;
  const input = { ...(rolldownOptions?.input as Record<string, string>), setup: 'setup/index.html' };
  return { ...config, build: { ...config.build, rolldownOptions: { ...rolldownOptions, input } } };
};
