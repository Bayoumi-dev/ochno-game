import config from '@colyseus/tools';
import { PRESENCE_ROOM_NAME, QUICK_ROOM_NAME, ROOM_NAME } from '@ochno/protocol';
import { defineRoom } from 'colyseus';

import { routes } from './http';
import { flushMonitoring } from './monitoring';
import { OchnoRoom } from './rooms/OchnoRoom';
import { PresenceRoom } from './rooms/PresenceRoom';

export default config({
  rooms: {
    [ROOM_NAME]: defineRoom(OchnoRoom),
    // Quick match only joins tables of the size you asked for (the client sends it as maxClients).
    [QUICK_ROOM_NAME]: defineRoom(OchnoRoom).filterBy(['maxClients']),
    [PRESENCE_ROOM_NAME]: defineRoom(PresenceRoom),
  },
  routes,
  initializeGameServer: (server) => {
    // On a deploy or restart, send any queued error reports before the process exits.
    server.onShutdown(flushMonitoring);
  },
});
