import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { cardColor, font } from '@/design/tokens';

import type { CardMetrics } from './metrics';

type Props = {
  m: CardMetrics;
  body: string;
  /** Ink band text; omitted on the card back. */
  band?: { name: string; suit: string; suitColor: string };
  accessibilityLabel: string;
  children: ReactNode;
};

/** Cream bezel, coloured face and the ink band that names the card. */
export function CardFrame({ m, body, band, accessibilityLabel, children }: Props) {
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      style={{
        width: m.width,
        height: m.height,
        padding: m.bezel,
        borderRadius: m.outerRadius,
        backgroundColor: cardColor.bezel,
      }}
    >
      <View style={[styles.inner, { borderRadius: m.innerRadius, backgroundColor: body }]}>
        <View
          style={{ width: m.faceWidth, height: band ? m.faceHeight : m.faceHeight + m.bandHeight }}
        >
          {children}
        </View>
        {band && (
          <View
            style={[styles.band, { height: m.bandHeight, paddingHorizontal: m.indexInset * 0.85 }]}
          >
            <BandText m={m} color={cardColor.bezel}>
              {band.name}
            </BandText>
            <BandText m={m} color={band.suitColor}>
              {band.suit}
            </BandText>
          </View>
        )}
      </View>
    </View>
  );
}

function BandText({ m, color, children }: { m: CardMetrics; color: string; children: string }) {
  return (
    <Text
      numberOfLines={1}
      style={{
        color,
        fontFamily: font.uiBold,
        fontSize: m.bandFontSize,
        letterSpacing: m.bandLetterSpacing,
        includeFontPadding: false,
      }}
    >
      {children.toUpperCase()}
    </Text>
  );
}

const styles = StyleSheet.create({
  inner: { flex: 1, overflow: 'hidden' },
  band: {
    backgroundColor: cardColor.inkBand,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
