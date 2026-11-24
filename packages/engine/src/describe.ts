import type { Card, NumberValue, Suit } from './types';

const NUMBER_NAMES: Record<NumberValue, string> = {
  0: 'Zero',
  1: 'One',
  2: 'Two',
  3: 'Three',
  4: 'Four',
  5: 'Five',
  6: 'Six',
  7: 'Seven',
  8: 'Eight',
  9: 'Nine',
};

const SUIT_NAMES: Record<Suit, string> = {
  ember: 'Ember',
  tide: 'Tide',
  moss: 'Moss',
  volt: 'Volt',
};

/** Display name of a suit, e.g. "Tide". */
export function suitName(suit: Suit): string {
  return SUIT_NAMES[suit];
}

/** Name of the card without its suit, e.g. "Seven", "Draw Two", "Wild +4". */
export function cardName(card: Card): string {
  switch (card.kind) {
    case 'number':
      return NUMBER_NAMES[card.value];
    case 'skip':
      return 'Skip';
    case 'reverse':
      return 'Reverse';
    case 'drawTwo':
      return 'Draw Two';
    case 'wild':
      return 'Wild';
    case 'wildDrawFour':
      return 'Wild +4';
  }
}

/** Short glyph for the card's corner index and centre, e.g. "7", "S", "+2", "W". */
export function cardGlyph(card: Card): string {
  switch (card.kind) {
    case 'number':
      return String(card.value);
    case 'skip':
      return 'S';
    case 'reverse':
      return 'R';
    case 'drawTwo':
      return '+2';
    case 'wild':
      return 'W';
    case 'wildDrawFour':
      return '+4';
  }
}

/** Full spoken label for screen readers, e.g. "Seven, Tide" or "Wild +4". */
export function cardLabel(card: Card): string {
  return 'suit' in card ? `${cardName(card)}, ${suitName(card.suit)}` : cardName(card);
}
