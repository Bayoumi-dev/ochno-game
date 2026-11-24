import config from '@colyseus/tools';
import { createEndpoint, createRouter, defineRoom } from 'colyseus';
import { PROTOCOL_VERSION, QUICK_ROOM_NAME, ROOM_NAME, type HealthResponse } from '@ochno/protocol';

import { OchnoRoom } from './rooms/OchnoRoom';

const startedAt = Date.now();

const health = createEndpoint('/health', { method: 'GET' }, async (): Promise<HealthResponse> => ({
  ok: true,
  protocolVersion: PROTOCOL_VERSION,
  uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
}));

export default config({
  rooms: {
    [ROOM_NAME]: defineRoom(OchnoRoom),
    [QUICK_ROOM_NAME]: defineRoom(OchnoRoom),
  },
  routes: createRouter({ health }),
});
