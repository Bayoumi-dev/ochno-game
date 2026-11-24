import { createMatch, eventsFor, viewFor, type Card, type GameEvent } from '@ochno/engine';
import { describe, expect, it } from 'vitest';

import { choreograph, DEAL_STAGGER_MS, FLIGHT_MS } from '../choreography';
import { feedbackFor } from '../feedback';

const players = ['me', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase() }));

function newMatch() {
  const { state, events } = createMatch({ players, seed: 11 });
  return { view: viewFor(state, 'me'), events: eventsFor(events, 'me') };
}

const card: Card = { id: 'ember-5-a', kind: 'number', suit: 'ember', value: 5 };

describe('choreograph', () => {
  it('deals every hand from the draw pile, one card at a time', () => {
    const { view, events } = newMatch();
    const { flights, handDelays, discardDelay } = choreograph(events, view);

    expect(flights).toHaveLength(7 * 4);
    expect(flights.every((f) => f.from === 'draw' && f.card === null)).toBe(true);
    expect(flights.filter((f) => f.to === 'hand')).toHaveLength(7);
    expect(new Set(flights.map((f) => f.delay)).size).toBe(28);
    expect(flights.at(-1)!.delay).toBe(27 * DEAL_STAGGER_MS);

    // Your cards appear as they land, and the first card turns over after the deal.
    expect(Object.keys(handDelays).sort()).toEqual(view.hand.map((c) => c.id).sort());
    expect(Math.max(...Object.values(handDelays))).toBeLessThanOrEqual(discardDelay);
  });

  it('flies opponent plays from their seat and draws to their seat', () => {
    const { view } = newMatch();
    const events: GameEvent[] = [
      { type: 'cardPlayed', playerId: 'b', card },
      { type: 'cardsDrawn', playerId: 'c', count: 2, cards: [], reason: 'penalty' },
    ];
    const { flights, discardDelay } = choreograph(events, view);
    expect(flights.map((f) => [f.from, f.to, f.card?.id ?? null])).toEqual([
      ['seat:b', 'discard', card.id],
      ['draw', 'seat:c', null],
      ['draw', 'seat:c', null],
    ]);
    expect(discardDelay).toBe(FLIGHT_MS);
    expect(flights[1]!.delay).toBeGreaterThan(0);
  });

  it("doesn't fly your card twice after an optimistic play", () => {
    const { view } = newMatch();
    const events: GameEvent[] = [{ type: 'cardPlayed', playerId: 'me', card }];
    expect(choreograph(events, view).flights).toHaveLength(1);
    const { flights, discardDelay } = choreograph(events, view, new Map([[card.id, 120]]));
    expect(flights).toEqual([]);
    expect(discardDelay).toBe(120);
  });

  it('caps the flights for a big draw but shows every card you get', () => {
    const { view } = newMatch();
    const cards = Array.from({ length: 6 }, (_, i) => ({ ...card, id: `c${i}` }));
    const events: GameEvent[] = [
      { type: 'cardsDrawn', playerId: 'me', count: 6, cards, reason: 'penalty' },
    ];
    const { flights, handDelays } = choreograph(events, view);
    expect(flights).toHaveLength(4);
    expect(Object.keys(handDelays)).toHaveLength(6);
  });
});

describe('feedbackFor', () => {
  it('buzzes on your turn and plays a sound', () => {
    expect(feedbackFor([{ type: 'turnStarted', playerId: 'me' }], 'me')).toEqual({
      sounds: ['turn'],
      haptic: 'light',
    });
    expect(feedbackFor([{ type: 'turnStarted', playerId: 'b' }], 'me')).toEqual({
      sounds: [],
      haptic: null,
    });
  });

  it('keeps the strongest vibration and at most two sounds', () => {
    const events: GameEvent[] = [
      { type: 'cardPlayed', playerId: 'b', card },
      { type: 'cardsDrawn', playerId: 'me', count: 2, cards: [], reason: 'penalty' },
      { type: 'ochnoCaught', playerId: 'b', targetId: 'me' },
    ];
    expect(feedbackFor(events, 'me')).toEqual({ sounds: ['draw', 'catch'], haptic: 'error' });
  });

  it('lets the end of a round speak for itself', () => {
    const events: GameEvent[] = [
      { type: 'cardPlayed', playerId: 'me', card },
      { type: 'roundWon', playerId: 'me', points: 40, scores: {} },
    ];
    expect(feedbackFor(events, 'me', new Set([card.id]))).toEqual({
      sounds: ['win'],
      haptic: 'success',
    });
  });

  it("doesn't repeat feedback for a card you already played", () => {
    const events: GameEvent[] = [{ type: 'cardPlayed', playerId: 'me', card }];
    expect(feedbackFor(events, 'me', new Set([card.id]))).toEqual({ sounds: [], haptic: null });
  });
});
