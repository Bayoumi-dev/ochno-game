import type { Rules } from './state';
import { isWild, type Card, type Suit } from './types';

/** Points a card is worth to the round winner when left in an opponent's hand. */
export function cardPoints(card: Card): number {
  switch (card.kind) {
    case 'number':
      return card.value;
    case 'skip':
    case 'reverse':
    case 'drawTwo':
      return 20;
    case 'wild':
    case 'wildDrawFour':
      return 50;
  }
}

export function handPoints(hand: readonly Card[]): number {
  return hand.reduce((sum, card) => sum + cardPoints(card), 0);
}

export type TableState = {
  topCard: Card;
  currentSuit: Suit;
  /** Cards owed by the player on turn (stacking only). */
  pendingDraw: number;
};

/**
 * Whether `card` may be played on the table.
 * Match the suit in play, or the number/symbol on top, or play any wild.
 * While a stacked draw is pending, only a card that adds to it can be played.
 */
export function canPlay(card: Card, table: TableState, rules: Rules): boolean {
  if (table.pendingDraw > 0) {
    if (!rules.stackDraws) return false;
    if (card.kind === 'wildDrawFour') return true;
    return card.kind === 'drawTwo' && table.topCard.kind === 'drawTwo';
  }
  if (isWild(card)) return true;
  if (card.suit === table.currentSuit) return true;
  const top = table.topCard;
  if (card.kind === 'number') return top.kind === 'number' && top.value === card.value;
  return top.kind === card.kind;
}

export function playableCards(hand: readonly Card[], table: TableState, rules: Rules): Card[] {
  return hand.filter((card) => canPlay(card, table, rules));
}

/** How many cards a play makes the next player draw. */
export function drawPenalty(card: Card): number {
  if (card.kind === 'drawTwo') return 2;
  if (card.kind === 'wildDrawFour') return 4;
  return 0;
}
