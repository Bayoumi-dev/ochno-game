import type { Card as CardModel, Direction, Suit } from '@ochno/engine';
import { useEffect, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  ZoomIn,
} from 'react-native-reanimated';

import { Card, cardMetrics } from '@/components/card';
import { CARD_ASPECT, color, font, radius, space, suitColor } from '@/design/tokens';
import { anchorRef, motionReduced } from '@/feel/flights';

/** The felt that fills the game screen, and what's drawn on it. */
export const tableColor = {
  /** Lit centre, mid tone and shadowed edges of the felt. */
  feltLight: '#16805F',
  felt: '#0F6A4E',
  feltEdge: '#073A2B',
  stitch: 'rgba(255,255,255,0.2)',
  label: 'rgba(255,255,255,0.6)',
} as const;

type Props = {
  width: number;
  height: number;
  direction: Direction;
  drawPileCount: number;
  discardHistory: CardModel[];
  currentSuit: Suit;
  hint: { lead: string; emphasis: string };
  /** Drawing is a legal move for you right now: the pile takes taps. */
  canDraw: boolean;
  /** You have nothing to play: the pile wiggles, outlined, with this label (e.g. "Tap to draw"). */
  nudge: string | null;
  onDraw: () => void;
  /** The new top card appears after this many ms, when its flight lands. */
  landDelay: number;
};

/** The middle circle: play direction, draw pile, discard pile and what to match. */
export function TableCenter({
  width,
  height,
  direction,
  drawPileCount,
  discardHistory,
  currentSuit,
  hint,
  canDraw,
  nudge,
  onDraw,
  landDelay,
}: Props) {
  const base = Math.min(width, height);
  // Inner margin, so nothing touches the circle's line.
  const rim = Math.max(8, Math.round(base * 0.05));
  const pileWidth = base * 0.25;
  const topWidth = base * 0.27;
  const round = Math.min(width, height) / 2;
  const pileRadius = cardMetrics(pileWidth).outerRadius;

  return (
    <View style={[styles.table, { width, height, borderRadius: round, padding: rim }]}>
      <View pointerEvents="none" style={[styles.stitch, { inset: 0, borderRadius: round }]} />
      <Animated.Text
        key={direction}
        entering={FadeIn.duration(300)}
        maxFontSizeMultiplier={1.3}
        style={[styles.direction, { marginTop: height * 0.09 }]}
      >
        {direction === 1 ? '↻ CLOCKWISE' : '↺ COUNTER-CLOCKWISE'}
      </Animated.Text>

      <View style={styles.piles}>
        <View style={styles.drawColumn}>
          <Pressable
            onPress={onDraw}
            disabled={!canDraw}
            accessibilityRole="button"
            accessibilityLabel={`Draw pile, ${drawPileCount} cards left`}
            accessibilityHint={canDraw ? (nudge ?? 'Tap to draw') : undefined}
            accessibilityState={{ disabled: !canDraw }}
            hitSlop={8}
          >
            <Wiggle on={Boolean(nudge)}>
              {nudge && (
                <View
                  pointerEvents="none"
                  style={[styles.outline, { borderRadius: pileRadius + 7 }]}
                />
              )}
              <View ref={anchorRef('draw')}>
                <View style={[styles.stacked, { top: 4, left: 4 }]}>
                  <Card width={pileWidth} />
                </View>
                <View style={[styles.stacked, { top: 2, left: 2 }]}>
                  <Card width={pileWidth} />
                </View>
                <Card width={pileWidth} />
              </View>
            </Wiggle>
          </Pressable>
          {nudge ? (
            <Animated.View entering={ZoomIn.springify().damping(14)} style={styles.nudge}>
              <Text maxFontSizeMultiplier={1.3} style={styles.nudgeText} numberOfLines={1}>
                {nudge}
              </Text>
            </Animated.View>
          ) : (
            <Text maxFontSizeMultiplier={1.3} style={styles.left}>{`${drawPileCount} left`}</Text>
          )}
        </View>

        <View style={{ width: topWidth * 1.25, height: topWidth * CARD_ASPECT * 1.12 }}>
          <View
            ref={anchorRef('discard')}
            pointerEvents="none"
            style={[
              styles.discard,
              {
                left: topWidth * 0.12,
                top: topWidth * 0.06,
                width: topWidth,
                height: topWidth * CARD_ASPECT,
              },
            ]}
          />
          {discardHistory.map((card, i) => {
            const isTop = i === discardHistory.length - 1;
            const w = isTop ? topWidth : topWidth * 0.94;
            return (
              <Animated.View
                key={card.id}
                // Fades in under the flying card just before it lands, so there's no gap.
                entering={
                  isTop ? FadeIn.delay(Math.max(0, landDelay - 60)).duration(60) : undefined
                }
                style={[
                  styles.discard,
                  {
                    left: isTop ? topWidth * 0.12 : topWidth * 0.08,
                    top: isTop ? topWidth * 0.06 : topWidth * 0.02,
                  },
                ]}
                importantForAccessibility={isTop ? 'yes' : 'no-hide-descendants'}
              >
                <View style={{ transform: [{ rotate: `${tilt(card.id, isTop)}deg` }] }}>
                  <Card card={card} width={w} />
                </View>
              </Animated.View>
            );
          })}
        </View>
      </View>

      <View style={[styles.hint, { marginBottom: height * 0.11, maxWidth: width * 0.78 }]}>
        <View style={[styles.dot, { backgroundColor: suitColor[currentSuit] }]} />
        <Text maxFontSizeMultiplier={1.3} style={styles.hintText} numberOfLines={2}>
          {`${hint.lead} `}
          <Text maxFontSizeMultiplier={1.3} style={styles.hintStrong}>
            {hint.emphasis}
          </Text>
        </Text>
      </View>
    </View>
  );
}

/** A gentle wiggle, every second or so, while `on`: "tap me". Still with reduced motion. */
function Wiggle({ on, children }: { on: boolean; children: ReactNode }) {
  const angle = useSharedValue(0);
  useEffect(() => {
    if (!on || motionReduced()) {
      cancelAnimation(angle);
      angle.set(withTiming(0, { duration: 120 }));
      return;
    }
    const step = { duration: 85 };
    angle.set(
      withRepeat(
        withSequence(
          withTiming(-7, step),
          withTiming(7, step),
          withTiming(-5, step),
          withTiming(5, step),
          withTiming(0, step),
          withDelay(650, withTiming(0, { duration: 0 })),
        ),
        -1,
      ),
    );
    return () => cancelAnimation(angle);
  }, [on, angle]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${angle.get()}deg` }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** A stable little tilt per card so the discard pile looks hand-thrown. */
function tilt(id: string, isTop: boolean): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  const range = isTop ? 6 : 16;
  return ((Math.abs(h) % 1000) / 1000) * range * 2 - range;
}

const styles = StyleSheet.create({
  table: {
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stitch: {
    position: 'absolute',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: tableColor.stitch,
  },
  direction: {
    color: tableColor.label,
    fontFamily: font.uiBold,
    fontSize: 11,
    letterSpacing: 2,
  },
  piles: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
  },
  drawColumn: { alignItems: 'center', marginTop: 8 },
  stacked: { position: 'absolute' },
  outline: {
    position: 'absolute',
    left: -6,
    top: -6,
    right: -10,
    bottom: -10,
    borderWidth: 3,
    borderColor: color.volt,
    boxShadow: '0 0 0 5px rgba(255, 194, 26, 0.25)',
  },
  left: { color: tableColor.label, fontFamily: font.ui, fontSize: 12, marginTop: space.sm + 4 },
  nudge: {
    marginTop: space.sm + 2,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: color.volt,
  },
  nudgeText: { color: color.ink, fontFamily: font.uiBold, fontSize: 12 },
  discard: { position: 'absolute' },
  hint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: color.ink,
  },
  dot: { width: 11, height: 11, borderRadius: 6 },
  hintText: { flexShrink: 1, color: color.textMuted, fontFamily: font.ui, fontSize: 13 },
  hintStrong: { color: color.text, fontFamily: font.uiBold },
});
