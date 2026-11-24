import { describe, expect, it } from 'vitest';

import { cardGlyph, cardLabel, cardName, createDeck, type Card } from '../index';

const seven: Card = { id: 't7', kind: 'number', suit: 'tide', value: 7 };
const drawTwo: Card = { id: 'm+2', kind: 'drawTwo', suit: 'moss' };
const wild4: Card = { id: 'w4', kind: 'wildDrawFour' };

describe('card descriptions', () => {
  it('names cards like the ink band', () => {
    expect(cardName(seven)).toBe('Seven');
    expect(cardName(drawTwo)).toBe('Draw Two');
    expect(cardName(wild4)).toBe('Wild +4');
  });

  it('builds screen-reader labels with the suit', () => {
    expect(cardLabel(seven)).toBe('Seven, Tide');
    expect(cardLabel(drawTwo)).toBe('Draw Two, Moss');
    expect(cardLabel(wild4)).toBe('Wild +4');
  });

  it('gives every card a short corner glyph', () => {
    expect(cardGlyph(seven)).toBe('7');
    expect(cardGlyph({ id: 's', kind: 'skip', suit: 'ember' })).toBe('S');
    expect(cardGlyph({ id: 'r', kind: 'reverse', suit: 'volt' })).toBe('R');
    expect(cardGlyph(drawTwo)).toBe('+2');
    expect(cardGlyph({ id: 'w', kind: 'wild' })).toBe('W');
    expect(cardGlyph(wild4)).toBe('+4');
  });

  it('describes every card in the deck', () => {
    for (const card of createDeck()) {
      expect(cardLabel(card)).toMatch(/^[A-Z][\w +]+(, (Ember|Tide|Moss|Volt))?$/);
    }
  });
});
