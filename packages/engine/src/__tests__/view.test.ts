import { describe, expect, it } from 'vitest';

import { eventsFor, viewFor } from '../index';
import { num, ok, table, wild } from './helpers';

describe('viewFor', () => {
  const mine = num('moss', 2);
  const s = table({
    hands: { a: [mine, num('tide', 1)], b: [num('volt', 1), wild()], c: [num('ember', 4)] },
    drawPile: [num('ember', 9)],
  });

  it('shows your own hand and only counts for others', () => {
    const view = viewFor(s, 'a');
    expect(view.hand.map((c) => c.id)).toEqual(s.round.hands.a!.map((c) => c.id));
    expect(view.players.map((p) => p.cardCount)).toEqual([2, 2, 1]);
    expect(view.drawPileCount).toBe(1);
    const json = JSON.stringify(view);
    for (const card of [...s.round.hands.b!, ...s.round.hands.c!, ...s.round.drawPile]) {
      expect(json).not.toContain(card.id);
    }
  });

  it('lists the cards you can play, only on your turn', () => {
    expect(viewFor(s, 'a').playableCardIds).toEqual([mine.id]);
    expect(viewFor(s, 'b').playableCardIds).toEqual([]);
  });

  it('gives spectators no hand', () => {
    const view = viewFor(s, null);
    expect(view.you).toBeNull();
    expect(view.hand).toEqual([]);
    expect(viewFor(s, 'stranger').you).toBeNull();
  });
});

describe('eventsFor', () => {
  it('hides the cards other players draw', () => {
    const s = table({
      hands: { a: [num('tide', 1)], b: [num('tide', 2)] },
      drawPile: [num('volt', 3)],
    });
    const { events } = ok(s, { type: 'draw', playerId: 'a' });
    const drawnFor = (viewer: string) =>
      eventsFor(events, viewer).find((e) => e.type === 'cardsDrawn');
    expect(drawnFor('a')).toMatchObject({
      count: 1,
      cards: [{ kind: 'number', suit: 'volt', value: 3 }],
    });
    expect(drawnFor('b')).toMatchObject({ count: 1, cards: [] });
  });
});
