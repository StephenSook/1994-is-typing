// What runs in the practice copy, whose it is and where its source is. Shown wherever the practice copy is offered.
import { createElement as h } from 'react';
import engine from './js-dos/LICENSE.txt?url';
import sccv from './sccv/LICENSE.txt?url';

export const NOTICES = [
  { name: 'SCCV', licence: 'GPL-3.0', text: sccv, source: 'https://github.com/lcarlin/SCCV/tree/7f1c3b4315c5f87582260874bcd546c6d806df31' },
  { name: 'js-dos 8.5.4, DOSBox', licence: 'GPL-2.0', text: engine, source: 'https://github.com/caiiiycuk/emulators/tree/e6f4e5449a5b17ae3ea0fdccfd453c8d299e9ea5' },
];

export function Notices({ sourceLabel = 'Source' }: { sourceLabel?: string }) {
  return h('p', { className: 'offer-notices' },
    NOTICES.map(({ name, licence, text, source }) =>
      h('span', { key: name }, h('bdi', null, name), ': ', h('a', { href: text }, licence), ', ',
        h('a', { href: source }, sourceLabel), ' ')));
}
