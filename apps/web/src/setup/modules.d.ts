/** A new reader each time. See build.ts. */
declare module 'virtual:fresh-reader' {
  type Reader = typeof import('../learn/rules/watch.js');
  export default function fresh(wasm: WebAssembly.Module): Pick<Reader, 'ask' | 'keep' | 'forget'>;
}
declare module 'virtual:samples' {
  const samples: import('./build').Sample[];
  export default samples;
}
