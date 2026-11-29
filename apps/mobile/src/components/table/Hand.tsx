import { cardLabel, type Card as CardModel } from '@ochno/engine';
import { useEffect, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, {
  FadeInDown,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { Card, cardMetrics } from '@/components/card';
import { CARD_ASPECT, color } from '@/design/tokens';
import { anchorRef } from '@/feel/flights';

/** A card to shake because the server refused it; `n` restarts the shake. */
export type Shake = { cardId: string; n: number };

type Props = {
  cards: CardModel[];
  width: number;
  cardWidth: number;
  playableIds: string[];
  /** A card held up (a wild while you pick its suit). */
  selectedId: string | null;
  /** Your turn: light up the cards you can play and dim the rest. */
  dimUnplayable: boolean;
  /** New cards appear after these delays (ms), as their flights land. */
  enterDelays: Record<string, number>;
  shake: Shake | null;
  onPress: (cardId: string) => void;
};

const MIN_SPACING = 30;
const LIFT = 22;
/** Lit (playable) cards stand a little prouder than the rest. */
const LIT_LIFT = 10;
const OUTLINE = 3;
/** The outer cards of a long hand drop no lower than this, so they stay in view. */
const ARC_DROP = 24;
const MOVE = LinearTransition.duration(180);

/**
 * Your cards, fanned on a gentle arc. On your turn the playable ones light up and a tap
 * plays them. Scrolls sideways when the hand gets long.
 */
export function Hand({
  cards,
  width,
  cardWidth,
  playableIds,
  selectedId,
  dimUnplayable,
  enterDelays,
  shake,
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
    <View ref={anchorRef('hand')} style={{ height }}>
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
          const lit = dimUnplayable && playable;
          const delay = enterDelays[card.id];
          return (
            <Animated.View
              key={card.id}
              entering={
                delay === undefined ? undefined : FadeInDown.delay(Math.max(0, delay)).duration(200)
              }
              layout={MOVE}
              style={[
                styles.card,
                {
                  left: start + i * spacing,
                  top:
                    LIFT +
                    Math.min(Math.abs(offset) ** 2 * 1.4, ARC_DROP) -
                    (selected ? LIFT : lit ? LIT_LIFT : 0),
                  zIndex: i,
                },
              ]}
            >
              {/* The tilt lives on an inner view: layout animations own the outer transform. */}
              <View style={{ transform: [{ rotate: `${offset * maxAngle}deg` }] }}>
                <Shaker active={shake?.cardId === card.id ? shake.n : 0}>
                  <Pressable
                    ref={anchorRef(`card:${card.id}`)}
                    onPress={() => onPress(card.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`${cardLabel(card)}${
                      dimUnplayable ? (playable ? ', playable' : ', not playable') : ''
                    }`}
                    accessibilityHint={lit ? 'Tap to play' : undefined}
                    accessibilityState={{ selected, disabled: dim }}
                  >
                    {lit && (
                      <View
                        pointerEvents="none"
                        style={[styles.outline, { borderRadius: radius + OUTLINE }]}
                      />
                    )}
                    <Card card={card} width={cardWidth} />
                    {dim && (
                      <View style={[styles.dim, { borderRadius: radius }]} pointerEvents="none" />
                    )}
                  </Pressable>
                </Shaker>
              </View>
            </Animated.View>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** Shakes its child sideways each time `active` changes to a new non-zero value. */
function Shaker({ active, children }: { active: number; children: ReactNode }) {
  const x = useSharedValue(0);
  useEffect(() => {
    if (!active) return;
    x.set(
      withSequence(
        withTiming(-9, { duration: 45 }),
        withRepeat(withTiming(9, { duration: 80 }), 4, true),
        withTiming(0, { duration: 45 }),
      ),
    );
  }, [active, x]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  card: { position: 'absolute' },
  dim: { ...StyleSheet.absoluteFill, backgroundColor: color.ink, opacity: 0.55 },
  outline: {
    position: 'absolute',
    left: -OUTLINE,
    top: -OUTLINE,
    right: -OUTLINE,
    bottom: -OUTLINE,
    borderWidth: OUTLINE,
    borderColor: color.volt,
  },
});
