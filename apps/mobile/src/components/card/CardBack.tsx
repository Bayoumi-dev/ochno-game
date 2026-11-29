import { StyleSheet, Text, View } from 'react-native';

import { cardColor, font, suitColor } from '@/design/tokens';

import { CardFrame } from './CardFrame';
import type { CardMetrics } from './metrics';
import { SuitRow } from './Shapes';

/** Face-down card: the "ochno." wordmark with the four suit shapes underneath. */
export function CardBack({ m }: { m: CardMetrics }) {
  return (
    <CardFrame m={m} body={cardColor.backBody} accessibilityLabel="Ochno card, face down">
      <View style={[styles.fill, { gap: m.backGap }]}>
        <Text
          allowFontScaling={false}
          numberOfLines={1}
          style={{
            fontFamily: font.display,
            fontSize: m.wordmarkFontSize,
            lineHeight: m.wordmarkFontSize * 1.12,
            color: cardColor.wordmark,
            includeFontPadding: false,
          }}
        >
          ochno<Text style={{ color: suitColor.volt }}>.</Text>
        </Text>
        <SuitRow size={m.backShapeSize} gap={m.backShapeGap} />
      </View>
    </CardFrame>
  );
}

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
});
