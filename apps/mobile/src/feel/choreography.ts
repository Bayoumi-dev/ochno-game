import type { Card, GameEvent, PlayerView } from '@ochno/engine';

/** Places on the table a card can fly between. */
export type AnchorKey = 'draw' | 'discard' | 'hand' | `seat:${string}`;

/** One card moving across the table. `card: null` flies face down. */
export type FlightPlan = { from: AnchorKey; to: AnchorKey; card: Card | null; delay: number };

export type Choreography = {
  flights: FlightPlan[];
  /** When each newly arrived card in your hand should appear (ms from now). */
  handDelays: Record<string, number>;
  /** When the new top card of the discard pile should appear (ms from now). */
  discardDelay: number;
};

/** How long one card takes to cross the table. */
export const FLIGHT_MS = 320;
/** Gap between cards while dealing. */
export const DEAL_STAGGER_MS = 40;
/** Gap between cards drawn together (a +2, a +4). */
export const DRAW_STAGGER_MS = 80;
/** Draws of more cards than this show this many flights. */
const MAX_DRAW_FLIGHTS = 4;

const seatOf = (playerId: string, you: string | null): AnchorKey =>
  playerId === you ? 'hand' : `seat:${playerId}`;

/**
 * Turns what just happened into card flights, in order.
 *
 * `flown` holds your own plays that already started flying when you tapped (optimistic
 * play), with the ms they still need to land; those don't fly again.
 */
export function choreograph(
  events: readonly GameEvent[],
  view: PlayerView,
  flown: ReadonlyMap<string, number> = new Map(),
): Choreography {
  const flights: FlightPlan[] = [];
  const handDelays: Record<string, number> = {};
  let discardDelay = 0;
  let cursor = 0;

  for (const e of events) {
    switch (e.type) {
      case 'roundStarted': {
        // Deal round the table, one card at a time, starting after the dealer.
        const n = view.players.length;
        const dealer = Math.max(
          0,
          view.players.findIndex((p) => p.id === e.dealerId),
        );
        let i = 0;
        for (let k = 0; k < e.handSize; k++) {
          for (let s = 1; s <= n; s++) {
            const player = view.players[(dealer + s) % n]!;
            const delay = cursor + i * DEAL_STAGGER_MS;
            flights.push({ from: 'draw', to: seatOf(player.id, view.you), card: null, delay });
            const yours = view.hand[k];
            if (player.id === view.you && yours) handDelays[yours.id] = delay + FLIGHT_MS;
            i++;
          }
        }
        cursor += i * DEAL_STAGGER_MS + FLIGHT_MS;
        // The first card turns over once everyone has their hand.
        discardDelay = cursor;
        cursor += FLIGHT_MS / 2;
        break;
      }
      case 'cardPlayed': {
        const remaining = flown.get(e.card.id);
        if (e.playerId === view.you && remaining !== undefined) {
          discardDelay = Math.max(0, remaining);
          cursor += discardDelay / 2;
          break;
        }
        flights.push({
          from: seatOf(e.playerId, view.you),
          to: 'discard',
          card: e.card,
          delay: cursor,
        });
        discardDelay = cursor + FLIGHT_MS;
        cursor += FLIGHT_MS / 2;
        break;
      }
      case 'cardsDrawn': {
        const shown = Math.min(e.count, MAX_DRAW_FLIGHTS);
        if (shown === 0) break;
        for (let k = 0; k < shown; k++) {
          const delay = cursor + k * DRAW_STAGGER_MS;
          flights.push({ from: 'draw', to: seatOf(e.playerId, view.you), card: null, delay });
        }
        // Your new cards appear as their flights land; extra cards land with the last one.
        e.cards.forEach((card, k) => {
          handDelays[card.id] = cursor + Math.min(k, shown - 1) * DRAW_STAGGER_MS + FLIGHT_MS;
        });
        cursor += (shown - 1) * DRAW_STAGGER_MS + FLIGHT_MS / 2;
        break;
      }
      default:
        break;
    }
  }

  return { flights, handDelays, discardDelay };
}
