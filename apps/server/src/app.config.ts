import config from '@colyseus/tools';
import {
  CATFIGHT_QUICK_ROOM_NAME,
  CATFIGHT_ROOM_NAME,
  DOMINOES_QUICK_ROOM_NAME,
  DOMINOES_ROOM_NAME,
  FIGHT_QUICK_ROOM_NAME,
  FIGHT_ROOM_NAME,
  LUDO_QUICK_ROOM_NAME,
  LUDO_ROOM_NAME,
  PRESENCE_ROOM_NAME,
  QUICK_ROOM_NAME,
  ROOM_NAME,
} from '@ochno/protocol';
import { defineRoom } from 'colyseus';

import { routes } from './http';
import { flushMonitoring } from './monitoring';
import { DominoRoom } from './rooms/DominoRoom';
import { FightRoom } from './rooms/FightRoom';
import { LudoRoom } from './rooms/LudoRoom';
import { OchnoRoom } from './rooms/OchnoRoom';
import { PresenceRoom } from './rooms/PresenceRoom';

export default config({
  rooms: {
    [ROOM_NAME]: defineRoom(OchnoRoom),
    // Quick match only joins tables of the size you asked for (the client sends it as maxClients).
    [QUICK_ROOM_NAME]: defineRoom(OchnoRoom).filterBy(['maxClients']),
    // Ludo works the same way; quick match is its own room name, so the games never mix.
    [LUDO_ROOM_NAME]: defineRoom(LudoRoom),
    [LUDO_QUICK_ROOM_NAME]: defineRoom(LudoRoom).filterBy(['maxClients', 'goal']),
    // Dominoes: quick match only pairs people who chose the same rules.
    [DOMINOES_ROOM_NAME]: defineRoom(DominoRoom),
    [DOMINOES_QUICK_ROOM_NAME]: defineRoom(DominoRoom).filterBy(['maxClients', 'dominoTable']),
    // Dudu Bubu fight: always two seats.
    [FIGHT_ROOM_NAME]: defineRoom(FightRoom),
    [FIGHT_QUICK_ROOM_NAME]: defineRoom(FightRoom).filterBy(['maxClients']),
    // Cat & Caty fight: the same fight at its own tables.
    [CATFIGHT_ROOM_NAME]: defineRoom(FightRoom),
    [CATFIGHT_QUICK_ROOM_NAME]: defineRoom(FightRoom).filterBy(['maxClients']),
    [PRESENCE_ROOM_NAME]: defineRoom(PresenceRoom),
  },
  routes,
  initializeGameServer: (server) => {
    // On a deploy or restart, send any queued error reports before the process exits.
    server.onShutdown(flushMonitoring);
  },
});
