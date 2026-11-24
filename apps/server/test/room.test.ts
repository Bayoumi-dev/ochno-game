import { boot, type ColyseusTestServer } from '@colyseus/testing';
import { HealthResponse, PROTOCOL_VERSION, ROOM_NAME } from '@ochno/protocol';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import app from '../src/app.config';
import type { OchnoRoom, Seat } from '../src/rooms/OchnoRoom';

describe('Ochno server', () => {
  let server: ColyseusTestServer;

  beforeAll(async () => {
    server = await boot(app);
  });
  afterAll(async () => {
    await server.shutdown();
  });
  afterEach(async () => {
    await server.cleanup();
  });

  it('serves /health', async () => {
    const res = await server.http.get('/health');
    const body = HealthResponse.parse(res.data);
    expect(body.protocolVersion).toBe(PROTOCOL_VERSION);
  });

  it('seats players who join with valid options', async () => {
    const room = await server.createRoom<OchnoRoom>(ROOM_NAME);
    const maya = await server.connectTo(room, {
      protocolVersion: PROTOCOL_VERSION,
      displayName: 'Maya',
    });
    const seats = new Promise<Seat[]>((resolve) => maya.onMessage('seats', resolve));
    await server.connectTo(room, { protocolVersion: PROTOCOL_VERSION, displayName: 'Omar' });

    expect([...room.seats.values()].map((s) => s.displayName)).toEqual(['Maya', 'Omar']);
    expect((await seats).length).toBeGreaterThanOrEqual(1);
  });

  it('rejects clients on another protocol version', async () => {
    const room = await server.createRoom<OchnoRoom>(ROOM_NAME);
    await expect(
      server.connectTo(room, { protocolVersion: PROTOCOL_VERSION + 1, displayName: 'Lin' }),
    ).rejects.toThrow(/update/i);
  });

  it('rejects invalid display names', async () => {
    const room = await server.createRoom<OchnoRoom>(ROOM_NAME);
    await expect(
      server.connectTo(room, { protocolVersion: PROTOCOL_VERSION, displayName: '' }),
    ).rejects.toThrow();
  });
});
