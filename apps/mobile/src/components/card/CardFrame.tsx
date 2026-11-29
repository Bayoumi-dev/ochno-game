import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { cardColor } from '@/design/tokens';

import type { CardMetrics } from './metrics';

type Props = {
  m: CardMetrics;
  /** Flat body colour. */
  body: string;
  accessibilityLabel: string;
  children: ReactNode;
};

/**
 * The card's body: one flat colour, a light rim, rounded corners and a hard drop shadow.
 * Children are laid out inside the rim.
 */
export function CardFrame({ m, body, accessibilityLabel, children }: Props) {
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      style={{
        width: m.width,
        height: m.height,
        borderRadius: m.outerRadius,
        boxShadow: [
          { offsetX: 0, offsetY: m.shadowOffset, blurRadius: 0, color: cardColor.shadow },
        ],
      }}
    >
      <View
        style={[
          styles.body,
          {
            borderRadius: m.outerRadius,
            borderWidth: m.border,
            backgroundColor: body,
          },
        ]}
      >
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, overflow: 'hidden', borderColor: cardColor.border },
});
