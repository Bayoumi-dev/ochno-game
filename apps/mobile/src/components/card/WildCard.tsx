import { cardGlyph, cardLabel, cardName, type WildCard as WildCardType } from '@ochno/engine';
import { StyleSheet, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';

import { ShapePath } from '@/design/shapes';
import { cardColor, color, suitColor } from '@/design/tokens';

import { CardFrame } from './CardFrame';
import { IndexText, ShadowText } from './Glyph';
import type { CardMetrics } from './metrics';

/** Wild and Wild +4: dark body, tile grid, the four suit shapes. */
export function WildCard({ card, m }: { card: WildCardType; m: CardMetrics }) {
  const w = m.faceWidth;
  const h = m.faceHeight;
  const isDrawFour = card.kind === 'wildDrawFour';

  return (
    <CardFrame
      m={m}
      body={cardColor.wildBody}
      accessibilityLabel={cardLabel(card)}
      band={{ name: cardName(card), suit: 'Wild', suitColor: cardColor.inkBandMuted }}
    >
      <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
        {/* Tile grid, cropped by the right edge */}
        <Rect
          x={w * 0.37}
          y={h * 0.27}
          width={w * 0.4}
          height={h * 0.34}
          fill={cardColor.wildTile}
        />
        <Rect
          x={w * 0.83}
          y={h * 0.27}
          width={w * 0.3}
          height={h * 0.34}
          fill={cardColor.wildTile}
        />
        <Rect
          x={w * 0.37}
          y={h * 0.66}
          width={w * 0.4}
          height={h * 0.4}
          fill={cardColor.wildTile}
        />
        <Rect
          x={w * 0.83}
          y={h * 0.66}
          width={w * 0.3}
          height={h * 0.4}
          fill={cardColor.wildTile}
        />

        {isDrawFour ? (
          // Row of small shapes under the +4
          <>
            <ShapePath
              shape="triangle"
              cx={w * 0.32}
              cy={h * 0.79}
              size={w * 0.1}
              fill={suitColor.ember}
            />
            <ShapePath
              shape="circle"
              cx={w * 0.46}
              cy={h * 0.79}
              size={w * 0.11}
              fill={suitColor.tide}
            />
            <ShapePath
              shape="square"
              cx={w * 0.6}
              cy={h * 0.79}
              size={w * 0.095}
              fill={suitColor.moss}
            />
            <ShapePath
              shape="diamond"
              cx={w * 0.74}
              cy={h * 0.79}
              size={w * 0.12}
              fill={suitColor.volt}
            />
          </>
        ) : (
          // Scattered large shapes
          <>
            <ShapePath
              shape="triangle"
              cx={w * 0.32}
              cy={h * 0.47}
              size={w * 0.3}
              fill={suitColor.ember}
              rotation={-8}
            />
            <ShapePath
              shape="circle"
              cx={w * 0.66}
              cy={h * 0.37}
              size={w * 0.26}
              fill={suitColor.tide}
            />
            <ShapePath
              shape="square"
              cx={w * 0.38}
              cy={h * 0.73}
              size={w * 0.25}
              fill={suitColor.moss}
              rotation={-8}
            />
            <ShapePath
              shape="diamond"
              cx={w * 0.72}
              cy={h * 0.67}
              size={w * 0.3}
              fill={suitColor.volt}
              rotation={-12}
            />
          </>
        )}
      </Svg>

      {isDrawFour && (
        <View style={[styles.center, { bottom: h * 0.28 }]}>
          <ShadowText
            size={m.centerFontSize * 0.75}
            color={color.cream}
            shadow={cardColor.glyphShadowOnDark}
            offset={m.glyphShadowOffset * 0.8}
          >
            +4
          </ShadowText>
        </View>
      )}

      <View style={[styles.abs, { top: m.indexInset * 0.75, left: m.indexInset }]}>
        <IndexText size={m.indexFontSize} color={color.cream}>
          {cardGlyph(card)}
        </IndexText>
      </View>
      <GridIcon m={m} />
    </CardFrame>
  );
}

/** Four little squares in the top-right corner, the wild "suit" mark. */
function GridIcon({ m }: { m: CardMetrics }) {
  const s = m.indexShapeSize;
  const cell = s * 0.42;
  const gap = s - cell * 2;
  return (
    <Svg
      width={s}
      height={s}
      style={[styles.abs, { top: m.indexInset * 1.05, right: m.indexInset }]}
    >
      {[0, 1].flatMap((row) =>
        [0, 1].map((col) => (
          <Rect
            key={`${row}${col}`}
            x={col * (cell + gap)}
            y={row * (cell + gap)}
            width={cell}
            height={cell}
            fill={color.cream}
          />
        )),
      )}
    </Svg>
  );
}

const styles = StyleSheet.create({
  center: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  abs: { position: 'absolute' },
});
