declare module '*/watch.js?spare' {
  type Reader = typeof import('../learn/rules/watch.js');
  export const ask: Reader['ask'];
  export const forget: Reader['forget'];
  export const keep: Reader['keep'];
  export const initSync: Reader['initSync'];
  const init: Reader['default'];
  export default init;
}
