// One import for a game page: window.ML = everything below.
export { Peer, NET, openCamera, scan, readSdp, encodeFields, decodeFields } from './link.js';
export { pairPhones } from './pair.js';
export { HostSession, GuestSession } from '../src/session.js';
export { Room } from '../src/room.js';
export { MultiplayerLink } from '../src/client.js';
import * as all from './ml.js';
window.ML = all;
