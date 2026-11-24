import {
  SUITS,
  type Action,
  type GameErrorCode,
  type GameEvent,
  type PlayerView,
} from '@ochno/engine';
import { z } from 'zod';

/**
 * Bump when a message shape changes incompatibly.
 * The server refuses clients on a different version and the app asks the player to update.
 */
export const PROTOCOL_VERSION = 2;

/** Name of the Colyseus room that hosts an Ochno match. */
export const ROOM_NAME = 'ochno';

export const MAX_PLAYERS = 4;
export const MIN_PLAYERS = 2;

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

/** Response of the server's GET /health endpoint. */
export const HealthResponse = z.object({
  ok: z.literal(true),
  protocolVersion: z.number().int(),
  uptimeSeconds: z.number().nonnegative(),
});
export type HealthResponse = z.infer<typeof HealthResponse>;

// ---------------------------------------------------------------------------
// Joining
// ---------------------------------------------------------------------------

/** Options a client sends when joining a room. */
export const JoinOptions = z.object({
  protocolVersion: z.number().int(),
  displayName: z.string().trim().min(1).max(20),
});
export type JoinOptions = z.infer<typeof JoinOptions>;

// ---------------------------------------------------------------------------
// Client → server (game moves)
// ---------------------------------------------------------------------------

const Id = z.string().min(1).max(64);
const SuitSchema = z.enum(SUITS);
/** The `version` of the PlayerView the move was made from; stale moves are rejected. */
const StateVersion = z.number().int().nonnegative();

/** Every message a client may send, keyed by message type, with its validated payload. */
export const ClientMessages = {
  play: z.object({ stateVersion: StateVersion, cardId: Id, chosenSuit: SuitSchema.optional() }),
  draw: z.object({ stateVersion: StateVersion }),
  pass: z.object({ stateVersion: StateVersion }),
  callOchno: z.object({}),
  catchOchno: z.object({ targetId: Id }),
} as const;

export type ClientMessageType = keyof typeof ClientMessages;
export type ClientMessage<T extends ClientMessageType = ClientMessageType> = z.infer<
  (typeof ClientMessages)[T]
>;

/** Messages that must match the current state version (turn moves). */
const VERSIONED: ReadonlySet<ClientMessageType> = new Set(['play', 'draw', 'pass']);

export type ParsedClientMessage =
  | { ok: true; action: Action; stateVersion: number | null }
  | { ok: false; error: 'unknownMessage' | 'invalidMessage' };

/**
 * Validates a raw client message and turns it into an engine action for `playerId`.
 * Call ochno and catches aren't versioned: they're races by design.
 */
export function parseClientMessage(
  type: string,
  payload: unknown,
  playerId: string,
): ParsedClientMessage {
  if (!Object.hasOwn(ClientMessages, type)) return { ok: false, error: 'unknownMessage' };
  const t = type as ClientMessageType;
  const parsed = ClientMessages[t].safeParse(payload ?? {});
  if (!parsed.success) return { ok: false, error: 'invalidMessage' };
  const data = parsed.data as Record<string, unknown>;
  const stateVersion = VERSIONED.has(t) ? (data.stateVersion as number) : null;

  let action: Action;
  switch (t) {
    case 'play': {
      const m = data as ClientMessage<'play'>;
      action = m.chosenSuit
        ? { type: 'play', playerId, cardId: m.cardId, chosenSuit: m.chosenSuit }
        : { type: 'play', playerId, cardId: m.cardId };
      break;
    }
    case 'draw':
      action = { type: 'draw', playerId };
      break;
    case 'pass':
      action = { type: 'pass', playerId };
      break;
    case 'callOchno':
      action = { type: 'callOchno', playerId };
      break;
    case 'catchOchno':
      action = {
        type: 'catchOchno',
        playerId,
        targetId: (data as ClientMessage<'catchOchno'>).targetId,
      };
      break;
  }
  return { ok: true, action, stateVersion };
}

// ---------------------------------------------------------------------------
// Server → client
// ---------------------------------------------------------------------------

export const ServerMessageType = {
  /** A fresh PlayerView plus the events (redacted for this player) that led to it. */
  state: 'state',
  /** A move was rejected. */
  error: 'error',
} as const;

export type StateMessage = { view: PlayerView; events: GameEvent[] };

export type ErrorCode =
  GameErrorCode | 'unknownMessage' | 'invalidMessage' | 'staleState' | 'gameNotStarted';

export type ErrorMessage = { code: ErrorCode; message: string };

const ERROR_TEXT: Record<ErrorCode, string> = {
  notPlaying: 'The round is over.',
  unknownPlayer: "You're not seated in this game.",
  notYourTurn: "It's not your turn.",
  cardNotInHand: "That card isn't in your hand.",
  illegalCard: "That card can't be played now.",
  suitRequired: 'Pick a suit for your wild.',
  suitNotAllowed: 'Only wilds choose a suit.',
  mustPlayDrawnCardOrPass: 'Play the card you drew, or pass.',
  nothingToPass: 'Draw a card before passing.',
  cannotCallOchno: 'You can call Ochno! when you have two cards or fewer.',
  cannotCatch: 'Too late, nobody to catch.',
  roundNotOver: 'The round is still going.',
  unknownMessage: 'Unknown message.',
  invalidMessage: 'Invalid message.',
  staleState: 'The table changed. Try again.',
  gameNotStarted: "The game hasn't started yet.",
};

export function errorMessage(code: ErrorCode): ErrorMessage {
  return { code, message: ERROR_TEXT[code] };
}
