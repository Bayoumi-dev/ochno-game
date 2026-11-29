import { cardGlyph, cardLabel, type ActionCard, type NumberCard } from '@ochno/engine';
import { StyleSheet, View } from 'react-native';

import { suitPalette } from '@/design/tokens';

import { ActionIcon } from './ActionIcon';
import { CardFrame } from './CardFrame';
import { CardText } from './CardText';
import type { CardMetrics } from './metrics';
import { SuitShape } from './Shapes';

type Props = { card: NumberCard | ActionCard; m: CardMetrics };

/**
 * Number and action cards: one flat suit colour, the index in the top-left corner and the
 * suit's own shape in the middle with the numeral (or icon) on it.
 */
export function SuitedCard({ card, m }: Props) {
  const p = suitPalette[card.suit];

  return (
    <CardFrame m={m} body={p.body} accessibilityLabel={cardLabel(card)}>
      <View style={[styles.fill, { paddingTop: m.centerOffset }]}>
        <View style={{ width: m.shapeSize, height: m.shapeSize }}>
          <SuitShape suit={card.suit} size={m.shapeSize} fill={p.tint} />
          <View style={[styles.fill, card.suit === 'ember' && { paddingTop: m.triangleLift }]}>
            <Face card={card} m={m} color={p.glyph} where="center" />
          </View>
        </View>
      </View>
      <View style={[styles.index, { left: m.indexLeft, top: m.indexTop }]}>
        <Face card={card} m={m} color={p.glyph} where="index" />
      </View>
    </CardFrame>
  );
}

/** The numeral, "+2" or action icon, at index or centre size. */
function Face({
  card,
  m,
  color,
  where,
}: {
  card: NumberCard | ActionCard;
  m: CardMetrics;
  color: string;
  where: 'index' | 'center';
}) {
  const index = where === 'index';
  // The triangle narrows towards the top: wide content shrinks a little to stay inside it.
  const k = !index && card.suit === 'ember' ? m.triangleShrink : 1;
  if (card.kind === 'skip') {
    return (
      <ActionIcon kind="skip" size={index ? m.indexSkipSize : m.centerSkipSize * k} color={color} />
    );
  }
  if (card.kind === 'reverse') {
    return (
      <ActionIcon
        kind="reverse"
        size={index ? m.indexReverseSize : m.centerReverseSize * k}
        color={color}
      />
    );
  }
  const glyph = cardGlyph(card);
  const wide = glyph.length > 1;
  const size = index
    ? wide
      ? m.indexFontSizeWide
      : m.indexFontSize
    : wide
      ? m.centerFontSizeWide * k
      : m.centerFontSize;
  return (
    <CardText size={size} color={color}>
      {glyph}
    </CardText>
  );
}

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  index: { position: 'absolute' },
});
