import { describe, expect, it } from 'vitest';

import { createDeck, DECK_SIZE, SUITS } from '../index';

describe('createDeck', () => {
  const deck = createDeck();

  it('has 108 cards with unique ids', () => {
    expect(deck).toHaveLength(DECK_SIZE);
    expect(new Set(deck.map((c) => c.id)).size).toBe(DECK_SIZE);
  });

  it('has 25 coloured cards per suit', () => {
    for (const suit of SUITS) {
      expect(deck.filter((c) => 'suit' in c && c.suit === suit)).toHaveLength(25);
    }
  });

  it('has one 0 and two of each 1–9 per suit', () => {
    for (const suit of SUITS) {
      const numbers = deck.filter((c) => c.kind === 'number' && c.suit === suit);
      expect(numbers.filter((c) => c.kind === 'number' && c.value === 0)).toHaveLength(1);
      for (let v = 1; v <= 9; v++) {
        expect(numbers.filter((c) => c.kind === 'number' && c.value === v)).toHaveLength(2);
      }
    }
  });

  it('has four of each wild', () => {
    expect(deck.filter((c) => c.kind === 'wild')).toHaveLength(4);
    expect(deck.filter((c) => c.kind === 'wildDrawFour')).toHaveLength(4);
  });
});
