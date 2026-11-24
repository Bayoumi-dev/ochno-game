import type { GameEvent, PlayerView, Suit } from '@ochno/engine';
import type { ErrorMessage } from '@ochno/protocol';

/** A move the local player makes. The client adds who made it and the state version. */
export type Move =
  | { type: 'play'; cardId: string; chosenSuit?: Suit }
  | { type: 'draw' }
  | { type: 'pass' }
  | { type: 'callOchno' }
  | { type: 'catchOchno'; targetId: string }
  | { type: 'nextRound' };

export type GameUpdate = { view: PlayerView; events: GameEvent[] };

export type GameListener = {
  onUpdate: (update: GameUpdate) => void;
  onError: (error: ErrorMessage) => void;
};

/**
 * What the game screen talks to. The offline client runs the engine and bots on the
 * phone; the online client (M4) sends the same moves to the game server.
 */
export interface GameClient {
  start(listener: GameListener): void;
  send(move: Move): void;
  dispose(): void;
}
