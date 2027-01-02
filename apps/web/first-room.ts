// The still picture of the room goes into index.html, so it is there before any script.
import { roomHtml } from './src/look/room/still.ts';

/** Windows that begin with the form see the room later. They load one invisible dot in its place. */
const LATER = '(max-width: 767.98px), (max-width: 1099.98px) and (max-height: 959.98px), (max-height: 619.98px)';
const DOT = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

/** A visitor who turned the lamp off last time never sees it on again for a moment. */
const DARK = `try{if(localStorage['1994:set:night']==='on'){const r=document.getElementById('room-first');r.innerHTML=r.innerHTML.replaceAll('room-day','room-night');r.dataset.night=''}}catch{}`;

export const firstRoom = () =>
  `<div id="room-first" class="backroom">${roomHtml()
    .replace(/<source media="\(max-width: 767\.98px\)"[^>]*>/g, '')
    .replace('data-light="day">', `data-light="day"><source media="${LATER}" srcset="${DOT}">`)
  }</div><script>${DARK}</script>`;
