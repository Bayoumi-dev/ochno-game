import { SUITS, type ActionKind, type Card, type NumberValue } from './types';

const ACTIONS: readonly ActionKind[] = ['skip', 'reverse', 'drawTwo'];
const NUMBERS: readonly NumberValue[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/** Number of cards in a standard Ochno deck. */
export const DECK_SIZE = 108;

/**
 * Builds the standard 108-card deck in a fixed order.
 * Per suit: one 0, two each of 1–9, two Skip, two Reverse, two Draw Two.
 * Plus four Wild and four Wild +4. Card ids are stable and unique.
 */
export function createDeck(): Card[] {
  const cards: Card[] = [];
  for (const suit of SUITS) {
    for (const value of NUMBERS) {
      const copies = value === 0 ? 1 : 2;
      for (let copy = 0; copy < copies; copy++) {
        cards.push({ id: `${suit}-${value}-${copy}`, kind: 'number', suit, value });
      }
    }
    for (const kind of ACTIONS) {
      for (let copy = 0; copy < 2; copy++) {
        cards.push({ id: `${suit}-${kind}-${copy}`, kind, suit });
      }
    }
  }
  for (let copy = 0; copy < 4; copy++) {
    cards.push({ id: `wild-${copy}`, kind: 'wild' });
    cards.push({ id: `wildDrawFour-${copy}`, kind: 'wildDrawFour' });
  }
  return cards;
}
