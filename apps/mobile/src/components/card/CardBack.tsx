import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { ShapePath } from '@/design/shapes';
import { cardColor, color, font, suitColor } from '@/design/tokens';

import { CardFrame } from './CardFrame';
import type { CardMetrics } from './metrics';

/** Face-down card: the four shapes in a ring above the "ochno" wordmark. */
export function CardBack({ m }: { m: CardMetrics }) {
  const w = m.faceWidth;
  const h = m.faceHeight + m.bandHeight;
  const cx = w / 2;
  const cy = h * 0.38;
  const r = w * 0.33;
  const s = w * 0.16;

  return (
    <CardFrame m={m} body={cardColor.backBody} accessibilityLabel="Ochno card, face down">
      <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
        <Circle
          cx={cx}
          cy={cy}
          r={r}
          stroke={cardColor.backRing}
          strokeWidth={w * 0.012}
          fill="none"
        />
        <ShapePath
          shape="triangle"
          cx={cx - r * 0.38}
          cy={cy - r * 0.2}
          size={s}
          fill={suitColor.ember}
          rotation={-6}
        />
        <ShapePath
          shape="circle"
          cx={cx + r * 0.35}
          cy={cy - r * 0.36}
          size={s}
          fill={suitColor.tide}
        />
        <ShapePath
          shape="square"
          cx={cx - r * 0.26}
          cy={cy + r * 0.33}
          size={s * 0.85}
          fill={suitColor.moss}
          rotation={-8}
        />
        <ShapePath
          shape="diamond"
          cx={cx + r * 0.4}
          cy={cy + r * 0.2}
          size={s}
          fill={suitColor.volt}
          rotation={-14}
        />
      </Svg>
      <View style={[styles.wordmark, { top: h * 0.74 }]}>
        <Text
          style={{
            fontFamily: font.uiBold,
            fontSize: m.width * 0.17,
            letterSpacing: -m.width * 0.006,
            color: color.cream,
            includeFontPadding: false,
          }}
        >
          ochno
        </Text>
      </View>
    </CardFrame>
  );
}

const styles = StyleSheet.create({
  wordmark: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
});
