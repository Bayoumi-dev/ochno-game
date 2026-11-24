import { isWild, type Card as CardModel } from '@ochno/engine';
import { memo, useMemo } from 'react';

import { CardBack } from './CardBack';
import { cardMetrics } from './metrics';
import { SuitedCard } from './SuitedCard';
import { WildCard } from './WildCard';

type Props = {
  /** The card to show face up. Omit to show the card back. */
  card?: CardModel;
  /** Card width in dp; height follows the 5:7 ratio. */
  width: number;
};

/** An Ochno card at any size. Every dimension scales from `width`. */
export const Card = memo(function Card({ card, width }: Props) {
  const m = useMemo(() => cardMetrics(width), [width]);
  if (!card) return <CardBack m={m} />;
  if (isWild(card)) return <WildCard card={card} m={m} />;
  return <SuitedCard card={card} m={m} />;
});
