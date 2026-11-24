import type { Card as CardModel, Direction, Suit } from '@ochno/engine';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { Card } from '@/components/card';
import { color, font, radius, space, suitColor } from '@/design/tokens';

type Props = {
  size: number;
  direction: Direction;
  drawPileCount: number;
  discardHistory: CardModel[];
  currentSuit: Suit;
  hint: { lead: string; emphasis: string };
  canDraw: boolean;
  onDraw: () => void;
};

/** The round table: direction arc, draw pile, discard pile and what to match. */
export function TableCenter({
  size,
  direction,
  drawPileCount,
  discardHistory,
  currentSuit,
  hint,
  canDraw,
  onDraw,
}: Props) {
  const pileWidth = size * 0.235;
  const topWidth = size * 0.3;
  const r = size / 2;
  const arcR = r - size * 0.1;

  return (
    <View style={[styles.circle, { width: size, height: size, borderRadius: r }]}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Path
          d={`M ${r - arcR * 0.82} ${r - arcR * 0.57} A ${arcR} ${arcR} 0 0 1 ${r + arcR * 0.82} ${r - arcR * 0.57}`}
          stroke="rgba(246, 245, 236, 0.22)"
          strokeWidth={1.5}
          strokeDasharray="4 6"
          fill="none"
        />
      </Svg>
      <Text style={[styles.direction, { top: size * 0.12 }]}>
        {direction === 1 ? 'CLOCKWISE' : 'COUNTER-CLOCKWISE'}
      </Text>

      <View style={[styles.piles, { top: size * 0.22 }]}>
        <Pressable
          onPress={onDraw}
          disabled={!canDraw}
          accessibilityRole="button"
          accessibilityLabel={`Draw pile, ${drawPileCount} cards left`}
          style={styles.drawPile}
        >
          <View>
            <View style={[styles.stacked, { top: 6, left: 6 }]}>
              <Card width={pileWidth} />
            </View>
            <View style={[styles.stacked, { top: 3, left: 3 }]}>
              <Card width={pileWidth} />
            </View>
            <Card width={pileWidth} />
          </View>
          <Text style={styles.left}>{`${drawPileCount} left`}</Text>
        </Pressable>

        <View style={{ width: topWidth * 1.25, height: topWidth * 1.4 * 1.1 }}>
          {discardHistory.map((card, i) => {
            const isTop = i === discardHistory.length - 1;
            const w = isTop ? topWidth : topWidth * 0.94;
            return (
              <View
                key={`${card.id}-${i}`}
                style={[
                  styles.discard,
                  {
                    left: isTop ? topWidth * 0.12 : topWidth * 0.08,
                    top: isTop ? topWidth * 0.06 : topWidth * 0.02,
                    transform: [{ rotate: `${tilt(card.id, isTop)}deg` }],
                  },
                ]}
                importantForAccessibility={isTop ? 'yes' : 'no-hide-descendants'}
              >
                <Card card={card} width={w} />
              </View>
            );
          })}
        </View>
      </View>

      <View style={[styles.hint, { bottom: size * 0.075 }]}>
        <View style={[styles.dot, { backgroundColor: suitColor[currentSuit] }]} />
        <Text style={styles.hintText}>
          {`${hint.lead} `}
          <Text style={styles.hintStrong}>{hint.emphasis}</Text>
        </Text>
      </View>
    </View>
  );
}

/** A stable little tilt per card so the discard pile looks hand-thrown. */
function tilt(id: string, isTop: boolean): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  const range = isTop ? 6 : 16;
  return ((Math.abs(h) % 1000) / 1000) * range * 2 - range;
}

const styles = StyleSheet.create({
  circle: {
    alignSelf: 'center',
    backgroundColor: '#15161C',
    borderWidth: 1,
    borderColor: '#23242C',
    alignItems: 'center',
  },
  direction: {
    position: 'absolute',
    color: color.textMuted,
    fontFamily: font.uiBold,
    fontSize: 12,
    letterSpacing: 3,
  },
  piles: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.lg,
  },
  drawPile: { alignItems: 'center', marginTop: 12 },
  stacked: { position: 'absolute' },
  left: { color: color.textMuted, fontFamily: font.ui, fontSize: 14, marginTop: space.sm + 4 },
  discard: { position: 'absolute' },
  hint: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: 9,
    borderRadius: radius.pill,
    backgroundColor: color.ink,
    borderWidth: 1,
    borderColor: '#2A2B33',
  },
  dot: { width: 14, height: 14, borderRadius: 7 },
  hintText: { color: color.textMuted, fontFamily: font.ui, fontSize: 15 },
  hintStrong: { color: color.text, fontFamily: font.uiBold },
});
