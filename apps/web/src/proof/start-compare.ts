import { picker } from './picker';

picker(document, () => new Worker(new URL('./compare.worker.ts', import.meta.url), { type: 'module' }));
