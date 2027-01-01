// The still picture of the room goes into index.html, so it is there before any script.
import { roomHtml } from './src/look/room/still.ts';

/** Windows that begin with the form see the room later. They load one invisible dot in its place. */
const LATER = '(max-width: 767.98px), (max-width: 1099.98px) and (max-height: 959.98px), (max-height: 619.98px)';
const DOT = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

/** The same picture, 48 pixels wide. It stands there while the large one loads, so the name has light paper under it from the start. */
const SMALL = {
  day: 'UklGRigBAABXRUJQVlA4IBwBAACwBgCdASowABsAPu1gpk4ppSMiMBqqqTAdiUAXZCh4pp9i8IMY3+HwEUbmIBjz9QzIZBmyxvb2rkEykHNIAAD+8qG9cCiokPtssgXpGbAC7vLEepN0p2IsGGodrO0PRVNf9wNgtf8xJP7C55IdCM0NU+R/2sflkT2JlcpZwime3mD/v++NXVVlxqIUysh2a3Q/r9sNvmPnINMvMcE7mfUdzDs8TI7S4Qk334bXj6RFSos8alOJhDYxSo6DdaSpU+T6f6AVWe1LwFy4p6OZ1BotYEH4Qr0DSv27Nbb7D+o1ACwq5Bh6D7qpxfpxDZPvlzM9rWuxEIsmbYuYZ79WG0HKjNg+RS6QP+GCqD8QNbKGrohQYQR8iWTTPDAAAA==',
  night: 'UklGRqIAAABXRUJQVlA4IJYAAACwBQCdASowABsAPu1iq08ppSOiKrgN+TAdiWcAz6AitsxS5ecXCE9X1FBqfcnwsNOYBNQPLgAA/vdzTlr5eXzBx1oTG8AbSymEuH8yrDwbxxMi0e7F+Y7qFUThYw5FJ4pRrEP9HqkX5dtBAz/vsiSD6PARdYnvDBP7elo+hBIFQ313SVNjDuMj7jNDKH9XC1JbRJoAAAA=',
};

/** A visitor who turned the lamp off last time never sees it on again for a moment. */
const DARK = `try{if(localStorage['1994:set:night']==='on'){const r=document.getElementById('room-first');r.innerHTML=r.innerHTML.replaceAll('room-day','room-night').replace('${SMALL.day}','${SMALL.night}')}}catch{}`;

export const firstRoom = (base = '/') =>
  `<div id="room-first" class="backroom">${roomHtml(base + 'room/')
    .replace(/<source media="\(max-width: 767\.98px\)"[^>]*>/g, '')
    .replace('data-light="day">', `data-light="day"><source media="${LATER}" srcset="${DOT}">`)
    .replace('class="backroom-picture"', `class="backroom-picture" style="background:url(data:image/webp;base64,${SMALL.day}) 0 0/100% 100%"`)
  }</div><script>${DARK}</script>`;
