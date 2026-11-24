import { z } from 'zod';

/**
 * Bump when a message shape changes incompatibly.
 * The server refuses clients on a different version and the app asks the player to update.
 */
export const PROTOCOL_VERSION = 1;

/** Name of the Colyseus room that hosts an Ochno match. */
export const ROOM_NAME = 'ochno';

export const MAX_PLAYERS = 4;
export const MIN_PLAYERS = 2;

/** Response of the server's GET /health endpoint. */
export const HealthResponse = z.object({
  ok: z.literal(true),
  protocolVersion: z.number().int(),
  uptimeSeconds: z.number().nonnegative(),
});
export type HealthResponse = z.infer<typeof HealthResponse>;

/** Options a client sends when joining a room. */
export const JoinOptions = z.object({
  protocolVersion: z.number().int(),
  displayName: z.string().trim().min(1).max(20),
});
export type JoinOptions = z.infer<typeof JoinOptions>;
