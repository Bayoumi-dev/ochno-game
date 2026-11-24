import {
  cardGlyph,
  cardLabel,
  cardName,
  suitName,
  type NumberCard,
  type ActionCard,
} from '@ochno/engine';
import { StyleSheet, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';

import { ShapePath, suitShape } from '@/design/shapes';
import { suitPalette } from '@/design/tokens';

import { ActionIcon } from './ActionIcon';
import { CardFrame } from './CardFrame';
import { IndexText, ShadowIcon, ShadowText } from './Glyph';
import type { CardMetrics } from './metrics';

type Props = { card: NumberCard | ActionCard; m: CardMetrics };

/** Number and action cards: suit body, big translucent suit shape, index and centre glyph. */
export function SuitedCard({ card, m }: Props) {
  const p = suitPalette[card.suit];
  const shape = suitShape(card.suit);
  const glyph = cardGlyph(card);

  return (
    <CardFrame
      m={m}
      body={p.body}
      accessibilityLabel={cardLabel(card)}
      band={{ name: cardName(card), suit: suitName(card.suit), suitColor: p.bandLabel }}
    >
      <BackgroundShape m={m} suit={card.suit} fill={p.overlay} />

      <View style={[styles.center, { paddingTop: m.faceHeight * 0.08 }]}>
        {card.kind === 'skip' || card.kind === 'reverse' ? (
          <ShadowIcon
            size={m.centerIconSize}
            offset={m.glyphShadowOffset * 0.6}
            render={(role) => (
              <ActionIcon
                kind={card.kind as 'skip' | 'reverse'}
                size={m.centerIconSize}
                color={role === 'shadow' ? p.glyphShadow : p.glyph}
              />
            )}
          />
        ) : (
          <ShadowText
            size={card.kind === 'drawTwo' ? m.centerFontSize * 0.78 : m.centerFontSize}
            color={p.glyph}
            shadow={p.glyphShadow}
            offset={m.glyphShadowOffset}
          >
            {glyph}
          </ShadowText>
        )}
      </View>

      <View style={[styles.index, { top: m.indexInset * 0.75, left: m.indexInset }]}>
        <IndexText size={m.indexFontSize} color={p.glyph}>
          {glyph}
        </IndexText>
      </View>
      <View
        style={[
          styles.index,
          {
            top: m.indexInset * 1.05,
            right: m.indexInset,
            width: m.indexShapeSize,
            height: m.indexShapeSize,
          },
        ]}
      >
        <Svg
          width={m.indexShapeSize}
          height={m.indexShapeSize}
          viewBox={`0 0 ${m.indexShapeSize} ${m.indexShapeSize}`}
        >
          <ShapePath
            shape={shape}
            cx={m.indexShapeSize / 2}
            cy={m.indexShapeSize / 2}
            size={m.indexShapeSize * (shape === 'circle' ? 0.9 : 0.85)}
            fill={p.glyph}
          />
        </Svg>
      </View>
    </CardFrame>
  );
}

/** The large, partly cropped suit shape behind the centre glyph. */
function BackgroundShape({
  m,
  suit,
  fill,
}: {
  m: CardMetrics;
  suit: NumberCard['suit'];
  fill: string;
}) {
  const w = m.faceWidth;
  const h = m.faceHeight;
  let shape;
  switch (suitShape(suit)) {
    case 'triangle':
      shape = <ShapePath shape="triangle" cx={w * 0.7} cy={h * 0.72} size={w * 0.85} fill={fill} />;
      break;
    case 'circle':
      shape = <ShapePath shape="circle" cx={w * 0.8} cy={h * 0.6} size={w * 1.05} fill={fill} />;
      break;
    case 'square':
      // Square anchored at a third of the way in, running off the right and bottom edges.
      shape = <Rect x={w * 0.33} y={h * 0.32} width={w} height={h} fill={fill} />;
      break;
    case 'diamond':
      shape = <ShapePath shape="diamond" cx={w * 0.74} cy={h * 0.63} size={w * 1.05} fill={fill} />;
      break;
  }
  return (
    <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
      {shape}
    </Svg>
  );
}

const styles = StyleSheet.create({
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  index: { position: 'absolute' },
});
