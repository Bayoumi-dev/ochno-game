import { cardGlyph, cardLabel, type WildCard as WildCardType } from '@ochno/engine';
import { StyleSheet, View } from 'react-native';

import { cardColor } from '@/design/tokens';

import { CardFrame } from './CardFrame';
import { CardText } from './CardText';
import type { CardMetrics } from './metrics';
import { Wheel } from './Shapes';

/** Wild and Wild +4: dark body with the four-colour ring; the +4 sits in a wider hole. */
export function WildCard({ card, m }: { card: WildCardType; m: CardMetrics }) {
  const isDrawFour = card.kind === 'wildDrawFour';
  const glyph = cardGlyph(card);

  return (
    <CardFrame m={m} body={cardColor.wildBody} accessibilityLabel={cardLabel(card)}>
      <View style={[styles.fill, { paddingTop: m.centerOffset }]}>
        {isDrawFour ? (
          <View style={{ width: m.wheelDrawFourSize, height: m.wheelDrawFourSize }}>
            <Wheel size={m.wheelDrawFourSize} hole={31} />
            <View style={styles.fill}>
              <CardText size={m.drawFourFontSize} color={cardColor.glyph}>
                +4
              </CardText>
            </View>
          </View>
        ) : (
          <Wheel size={m.wheelSize} hole={20} />
        )}
      </View>
      <View style={[styles.index, { left: m.indexLeft, top: m.indexTop }]}>
        <CardText
          size={glyph.length > 1 ? m.indexFontSizeWide : m.indexFontSize}
          color={cardColor.glyph}
        >
          {glyph}
        </CardText>
      </View>
    </CardFrame>
  );
}

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  index: { position: 'absolute' },
});
