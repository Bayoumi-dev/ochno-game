/** The four suits. Every suit is a colour and a shape. */
export const SUITS = ['ember', 'tide', 'moss', 'volt'] as const;
export type Suit = (typeof SUITS)[number];

export const SUIT_SHAPE = {
  ember: 'triangle',
  tide: 'circle',
  moss: 'square',
  volt: 'diamond',
} as const satisfies Record<Suit, string>;
export type SuitShape = (typeof SUIT_SHAPE)[Suit];

export type NumberValue = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
export type ActionKind = 'skip' | 'reverse' | 'drawTwo';
export type WildKind = 'wild' | 'wildDrawFour';

export type NumberCard = { id: string; kind: 'number'; suit: Suit; value: NumberValue };
export type ActionCard = { id: string; kind: ActionKind; suit: Suit };
export type WildCard = { id: string; kind: WildKind };

export type Card = NumberCard | ActionCard | WildCard;
export type CardKind = Card['kind'];

export function isWild(card: Card): card is WildCard {
  return card.kind === 'wild' || card.kind === 'wildDrawFour';
}
