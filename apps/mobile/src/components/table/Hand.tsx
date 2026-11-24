import { cardLabel, type Card as CardModel } from '@ochno/engine';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Card, cardMetrics } from '@/components/card';
import { CARD_ASPECT, color } from '@/design/tokens';

type Props = {
  cards: CardModel[];
  width: number;
  cardWidth: number;
  playableIds: string[];
  selectedId: string | null;
  /** Dim cards that can't be played (only meaningful on your turn). */
  dimUnplayable: boolean;
  onPress: (cardId: string) => void;
};

const MIN_SPACING = 30;
const LIFT = 22;

/** Your cards, fanned on a gentle arc. Scrolls sideways when the hand gets long. */
export function Hand({
  cards,
  width,
  cardWidth,
  playableIds,
  selectedId,
  dimUnplayable,
  onPress,
}: Props) {
  const n = cards.length;
  const cardHeight = cardWidth * CARD_ASPECT;
  const gutter = 12;
  const fit = n > 1 ? (width - gutter * 2 - cardWidth) / (n - 1) : 0;
  const spacing = n > 1 ? Math.max(MIN_SPACING, Math.min(cardWidth * 0.74, fit)) : 0;
  const contentWidth = Math.max(width, cardWidth + spacing * (n - 1) + gutter * 2);
  const start = (contentWidth - (cardWidth + spacing * (n - 1))) / 2;
  const maxAngle = Math.min(5, 36 / Math.max(n, 1));
  const height = cardHeight + LIFT + 28;
  const radius = cardMetrics(cardWidth).outerRadius;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      scrollEnabled={contentWidth > width}
      style={{ height, flexGrow: 0 }}
      contentContainerStyle={{ width: contentWidth, height }}
    >
      {cards.map((card, i) => {
        const offset = i - (n - 1) / 2;
        const playable = playableIds.includes(card.id);
        const selected = card.id === selectedId;
        const dim = dimUnplayable && !playable;
        return (
          <Pressable
            key={card.id}
            onPress={() => onPress(card.id)}
            accessibilityRole="button"
            accessibilityLabel={cardLabel(card)}
            accessibilityHint={
              playable ? (selected ? 'Tap again to play' : 'Tap to select') : undefined
            }
            accessibilityState={{ selected, disabled: dim }}
            style={[
              styles.card,
              {
                left: start + i * spacing,
                top: LIFT + Math.abs(offset) ** 2 * 1.4 + (selected ? -LIFT : 0),
                zIndex: i,
                transform: [{ rotate: `${offset * maxAngle}deg` }],
              },
            ]}
          >
            <Card card={card} width={cardWidth} />
            {dim && <View style={[styles.dim, { borderRadius: radius }]} pointerEvents="none" />}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: { position: 'absolute' },
  dim: { ...StyleSheet.absoluteFill, backgroundColor: color.ink, opacity: 0.55 },
});
