// The page takes everything about the room from here.
import './room.css';

export { RoomBehind, type RoomBehindProps } from './RoomBehind.tsx';
export { Room, type RoomOptions, type RoomStats } from './room.ts';
export { roomHtml } from './still.ts';
export { placesFor, type Places } from './camera.ts';
export { type RoomButton } from './buttons.ts';
export { keyFor } from './keys.ts';
export { AT_REST, type Disk, type RoomAction, type RoomEvent, type RoomListener, type RoomState } from './state.ts';
export { PHONE_CUT, PHONE_UNTIL, TWO_SCREENS_FROM, type Box, type Frame, type Screen } from './places.ts';
