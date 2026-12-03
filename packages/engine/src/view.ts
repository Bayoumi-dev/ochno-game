import { tableOf, topCard } from './game';
import { canPlay } from './rules';
import type { Direction, GameEvent, GameState, GameStatus, PlayerId, Rules } from './state';
import type { Card, Suit } from './types';

export type PlayerSummary = {
  id: PlayerId;
  name: string;
  cardCount: number;
  score: number;
  /** Called "Ochno!" and hasn't drawn since. */
  calledOchno: boolean;
  /** Down to one card without calling: others can catch them right now. */
  catchable: boolean;
  /** Left the match (forfeited): out of the game, with no cards and no turns. */
  left: boolean;
};

/**
 * Everything one player is allowed to know. This is the only game data the server
 * sends to a client: other hands and the draw pile order never leave the server.
 */
export type PlayerView = {
  version: number;
  status: GameStatus;
  rules: Rules;
  round: number;
  /** The viewer, or null for a spectator. */
  you: PlayerId | null;
  /** The viewer's own cards (empty for spectators). */
  hand: Card[];
  /** Ids of cards in `hand` the viewer may play now (empty when it isn't their turn). */
  playableCardIds: string[];
  /** The card the viewer just drew and may play or pass on. */
  drawnCardId: string | null;
  /** Seat order. */
  players: PlayerSummary[];
  dealerId: PlayerId;
  turnPlayerId: PlayerId;
  direction: Direction;
  topCard: Card;
  currentSuit: Suit;
  drawPileCount: number;
  discardCount: number;
  pendingDraw: number;
  roundWinnerId: PlayerId | null;
  matchWinnerId: PlayerId | null;
};

export function viewFor(state: GameState, viewer: PlayerId | null): PlayerView {
  const r = state.round;
  const you = viewer && state.players.some((p) => p.id === viewer) ? viewer : null;
  const hand = you ? (r.hands[you] ?? []).slice() : [];
  const turnPlayerId = state.players[r.turn]!.id;
  const yourTurn = state.status === 'playing' && you === turnPlayerId;

  let playableCardIds: string[] = [];
  if (yourTurn) {
    const table = tableOf(r);
    playableCardIds = hand
      .filter((c) => (r.drawnCardId ? c.id === r.drawnCardId : true))
      .filter((c) => canPlay(c, table, state.rules))
      .map((c) => c.id);
  }

  return {
    version: state.version,
    status: state.status,
    rules: { ...state.rules },
    round: r.number,
    you,
    hand,
    playableCardIds,
    drawnCardId: yourTurn ? r.drawnCardId : null,
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      cardCount: (r.hands[p.id] ?? []).length,
      score: state.scores[p.id] ?? 0,
      calledOchno: r.ochnoCalled.includes(p.id),
      catchable: r.ochnoVulnerable === p.id,
      left: state.out.includes(p.id),
    })),
    dealerId: state.players[r.dealer]!.id,
    turnPlayerId,
    direction: r.direction,
    topCard: topCard(r),
    currentSuit: r.currentSuit,
    drawPileCount: r.drawPile.length,
    discardCount: r.discardPile.length,
    pendingDraw: r.pendingDraw,
    roundWinnerId: r.winner,
    matchWinnerId: state.matchWinner,
  };
}

/** Events as one player may see them: cards drawn by others are hidden (count only). */
export function eventsFor(events: readonly GameEvent[], viewer: PlayerId | null): GameEvent[] {
  return events.map((e) =>
    e.type === 'cardsDrawn' && e.playerId !== viewer ? { ...e, cards: [] } : e,
  );
}
